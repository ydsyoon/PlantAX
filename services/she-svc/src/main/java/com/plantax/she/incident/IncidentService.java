package com.plantax.she.incident;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.she.permit.FlexibleTime;
import com.plantax.she.support.DocumentNumberGenerator;
import com.plantax.she.support.PlantEventPublisher;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class IncidentService {

    public record ActionRequest(@NotBlank @Size(max = 1000) String description, @Size(max = 64) String owner, LocalDate dueDate,
            @Pattern(regexp = "OPEN|IN_PROGRESS|DONE") String status) {
    }

    public record CreateRequest(
            @NotNull @Pattern(regexp = "NEAR_MISS|INCIDENT") String type,
            @NotBlank @Size(max = 300) String title,
            @Size(max = 1300) String description,
            @Size(max = 32) String unit,
            @Size(max = 32) String equipmentId,
            @Size(max = 10) List<@Size(max = 500) String> whys,
            List<@Valid ActionRequest> actions,
            String occurredAt) {
    }

    public record ActionView(Long id, String description, String owner, LocalDate dueDate, String status) {
    }

    public record IncidentView(Long id, String incidentNo, String type, String title, String description, String unit,
            String equipmentId, List<String> whys, List<ActionView> actions, String status, String reportedBy,
            Instant occurredAt, Instant createdAt) {
    }

    private final IncidentRepository incidents;
    private final IncidentActionRepository actions;
    private final DocumentNumberGenerator numbers;
    private final PlantEventPublisher plantEvents;
    private final Clock clock;

    public IncidentService(IncidentRepository incidents, IncidentActionRepository actions, DocumentNumberGenerator numbers,
            PlantEventPublisher plantEvents, Clock clock) {
        this.incidents = incidents;
        this.actions = actions;
        this.numbers = numbers;
        this.plantEvents = plantEvents;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<IncidentView> list() {
        List<Incident> found = incidents.findAllByOrderByOccurredAtDesc();
        Map<Long, List<IncidentAction>> byIncident = actions.findByIncidentIdInOrderByIdAsc(found.stream().map(Incident::getId).toList())
                .stream().collect(Collectors.groupingBy(IncidentAction::getIncidentId));
        return found.stream().map(incident -> view(incident, byIncident.getOrDefault(incident.getId(), List.of()))).toList();
    }

    @Transactional(readOnly = true)
    public IncidentView detail(Long id) {
        Incident incident = incidents.findById(id).orElseThrow(() -> ApiException.notFound("Incident", id));
        return view(incident, actions.findByIncidentIdInOrderByIdAsc(List.of(id)));
    }

    public IncidentView create(CreateRequest request, CurrentUser user) {
        Instant now = clock.instant();
        Instant occurredAt = FlexibleTime.parse("occurredAt", request.occurredAt());
        Incident incident = incidents.save(new Incident(numbers.next("INC"), request.type(), request.title(), request.description(),
                request.unit() == null ? "CDU-1" : request.unit(), request.equipmentId(), request.whys(), user.id(),
                occurredAt == null ? now : occurredAt, now));
        List<IncidentAction> saved = (request.actions() == null ? List.<ActionRequest>of() : request.actions()).stream()
                .map(action -> actions.save(new IncidentAction(incident.getId(), action.description(), action.owner(), action.dueDate(),
                        action.status() == null ? "OPEN" : action.status())))
                .toList();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("incidentNo", incident.getIncidentNo());
        payload.put("type", incident.getType());
        payload.put("title", incident.getTitle());
        payload.put("actions", saved.size());
        plantEvents.publish("INCIDENT", incident.getEquipmentId(), incident.getIncidentNo(),
                ("NEAR_MISS".equals(incident.getType()) ? "아차사고 보고: " : "사고 보고: ") + incident.getTitle(), payload);
        return view(incident, saved);
    }

    private static IncidentView view(Incident incident, List<IncidentAction> actionList) {
        return new IncidentView(incident.getId(), incident.getIncidentNo(), incident.getType(), incident.getTitle(),
                incident.getDescription(), incident.getUnitId(), incident.getEquipmentId(), incident.whyList(),
                actionList.stream().map(a -> new ActionView(a.getId(), a.getDescription(), a.getOwner(), a.getDueDate(), a.getStatus())).toList(),
                incident.getStatus(), incident.getReportedBy(), incident.getOccurredAt(), incident.getCreatedAt());
    }
}
