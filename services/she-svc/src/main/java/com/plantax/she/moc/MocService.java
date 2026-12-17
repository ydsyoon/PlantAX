package com.plantax.she.moc;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.she.permit.PermitService;
import com.plantax.she.support.DocumentNumberGenerator;
import com.plantax.she.support.PlantEventPublisher;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class MocService {

    public record CreateRequest(
            @NotBlank @Size(max = 300) String title,
            @Size(max = 32) String equipmentId,
            @NotNull ChangeType changeType,
            @Size(max = 1000) String before,
            @Size(max = 1000) String after,
            @Size(max = 2000) String reason,
            @Size(max = 64) String setpointTag) {
    }

    public record MocView(Long id, String mocNo, String title, String equipmentId, ChangeType changeType, String before,
            String after, String reason, String setpointTag, MocStatus status, String requestedBy, String approvedBy,
            Instant approvedAt, boolean applied, String applyResult, String processInstanceKey, Instant createdAt) {

        static MocView of(MocRequest moc) {
            return new MocView(moc.getId(), moc.getMocNo(), moc.getTitle(), moc.getEquipmentId(), moc.getChangeType(),
                    moc.getBefore(), moc.getAfter(), moc.getReason(), moc.getSetpointTag(), moc.getStatus(), moc.getRequestedBy(),
                    moc.getApprovedBy(), moc.getApprovedAt(), moc.isApplied(), moc.getApplyResult(), moc.getProcessInstanceKey(),
                    moc.getCreatedAt());
        }
    }

    private static final Logger log = LoggerFactory.getLogger(MocService.class);

    private final MocRequestRepository mocs;
    private final DocumentNumberGenerator numbers;
    private final SimSetpointClient sim;
    private final PlantEventPublisher plantEvents;
    private final ApplicationEventPublisher workflowEvents;
    private final Clock clock;

    public MocService(MocRequestRepository mocs, DocumentNumberGenerator numbers, SimSetpointClient sim,
            PlantEventPublisher plantEvents, ApplicationEventPublisher workflowEvents, Clock clock) {
        this.mocs = mocs;
        this.numbers = numbers;
        this.sim = sim;
        this.plantEvents = plantEvents;
        this.workflowEvents = workflowEvents;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<MocView> list() {
        return mocs.findAllByOrderByCreatedAtDesc().stream().map(MocView::of).toList();
    }

    @Transactional(readOnly = true)
    public MocView detail(String idOrNo) {
        return MocView.of(require(idOrNo));
    }

    public MocView create(CreateRequest request, CurrentUser user) {
        String setpointTag = null;
        if (request.changeType() == ChangeType.SETPOINT) {
            setpointTag = SetpointResolver.resolve(request.setpointTag(), request.equipmentId(), request.after()).tag();
        }
        MocRequest moc = mocs.save(new MocRequest(numbers.next("MOC"), request.title(), request.equipmentId(), request.changeType(),
                request.before(), request.after(), request.reason(), setpointTag, user.id(), clock.instant()));
        plantEvents.publish("MOC", moc.getEquipmentId(), moc.getMocNo(), "변경관리 요청: " + moc.getTitle(), payload(moc));
        workflowEvents.publishEvent(new MocEvents.Created(moc.getMocNo(), moc.getChangeType()));
        return MocView.of(moc);
    }

    public MocView approve(String idOrNo, CurrentUser user) {
        requireSafetyManager(user, "MOC approval");
        MocRequest moc = requireRequested(idOrNo);
        moc.decide(MocStatus.APPROVED, user.id(), clock.instant());
        if (moc.getChangeType() == ChangeType.SETPOINT) {
            SetpointResolver.Setpoint setpoint = SetpointResolver.resolve(moc.getSetpointTag(), moc.getEquipmentId(), moc.getAfter());
            try {
                sim.apply(setpoint.tag(), setpoint.value());
                moc.recordApplication(true, "process-sim 적용 완료: %s=%s".formatted(setpoint.tag(), setpoint.value()));
                Map<String, Object> payload = new LinkedHashMap<>();
                payload.put("mocNo", moc.getMocNo());
                payload.put("tag", setpoint.tag());
                payload.put("value", setpoint.value());
                payload.put("before", moc.getBefore());
                plantEvents.publish("SETPOINT", moc.getEquipmentId(), moc.getMocNo(),
                        "설정값 변경 적용 %s → %s".formatted(setpoint.tag(), setpoint.value()), payload);
            } catch (RuntimeException unavailable) {
                log.warn("Applying setpoint {} failed: {}", setpoint.tag(), unavailable.getMessage());
                moc.recordApplication(false, "process-sim 적용 실패: " + unavailable.getMessage());
            }
        }
        plantEvents.publish("MOC", moc.getEquipmentId(), moc.getMocNo(), "변경관리 승인: " + moc.getTitle(), payload(moc));
        workflowEvents.publishEvent(new MocEvents.Decided(moc.getMocNo(), moc.getStatus(), moc.isApplied()));
        return MocView.of(moc);
    }

    public MocView reject(String idOrNo, String reason, CurrentUser user) {
        requireSafetyManager(user, "MOC rejection");
        MocRequest moc = requireRequested(idOrNo);
        moc.decide(MocStatus.REJECTED, user.id(), clock.instant());
        moc.recordApplication(false, reason == null || reason.isBlank() ? "반려" : "반려: " + reason);
        plantEvents.publish("MOC", moc.getEquipmentId(), moc.getMocNo(), "변경관리 반려: " + moc.getTitle(), payload(moc));
        workflowEvents.publishEvent(new MocEvents.Decided(moc.getMocNo(), moc.getStatus(), false));
        return MocView.of(moc);
    }

    public void attachProcessInstance(String mocNo, String key) {
        mocs.findByMocNo(mocNo).ifPresent(moc -> moc.attachProcessInstance(key));
    }

    private MocRequest requireRequested(String idOrNo) {
        MocRequest moc = require(idOrNo);
        if (moc.getStatus() != MocStatus.REQUESTED) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_STATE", "MOC %s is already %s".formatted(moc.getMocNo(), moc.getStatus()),
                    Map.of("status", moc.getStatus().name()));
        }
        return moc;
    }

    private MocRequest require(String idOrNo) {
        if (idOrNo.chars().allMatch(Character::isDigit)) {
            return mocs.findById(Long.parseLong(idOrNo)).orElseThrow(() -> ApiException.notFound("MOC", idOrNo));
        }
        return mocs.findByMocNo(idOrNo).orElseThrow(() -> ApiException.notFound("MOC", idOrNo));
    }

    private static void requireSafetyManager(CurrentUser user, String action) {
        if (!user.hasAnyRole(PermitService.SAFETY_MANAGER_ROLES.toArray(String[]::new))) {
            throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", action + " requires SAFETY_MANAGER or ADMIN role",
                    Map.of("requiredRoles", List.of("ADMIN", "SAFETY_MANAGER")));
        }
    }

    private static Map<String, Object> payload(MocRequest moc) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("mocNo", moc.getMocNo());
        payload.put("changeType", moc.getChangeType().name());
        payload.put("status", moc.getStatus().name());
        payload.put("before", moc.getBefore());
        payload.put("after", moc.getAfter());
        payload.put("applied", moc.isApplied());
        return payload;
    }
}
