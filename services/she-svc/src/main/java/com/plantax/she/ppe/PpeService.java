package com.plantax.she.ppe;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.plantax.she.support.JsonStrings;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

@Service
@Transactional
public class PpeService {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record PpeMessage(String eventId, Long ts, String cameraId, String zone, String violation, Double confidence,
            List<Double> bbox, String snapshotUrl, String modelVersion) {
    }

    public record PpeView(String eventId, long ts, String cameraId, String zone, String violation, Double confidence,
            List<Double> bbox, String snapshotUrl, String modelVersion) {
    }

    private static final TypeReference<List<Double>> BBOX = new TypeReference<>() {
    };

    private final PpeViolationRepository violations;
    private final Clock clock;

    public PpeService(PpeViolationRepository violations, Clock clock) {
        this.violations = violations;
        this.clock = clock;
    }

    public boolean record(PpeMessage message) {
        if (message.zone() == null || message.violation() == null) {
            return false;
        }
        String eventId = message.eventId() == null ? UUID.randomUUID().toString() : message.eventId();
        if (violations.existsById(eventId)) {
            return false;
        }
        violations.save(new PpeViolation(eventId, message.ts() == null ? clock.instant() : Instant.ofEpochMilli(message.ts()),
                message.cameraId() == null ? "UNKNOWN" : message.cameraId(), message.zone(), message.violation(), message.confidence(),
                message.bbox() == null ? null : JsonStrings.write(message.bbox()), message.snapshotUrl(), message.modelVersion()));
        return true;
    }

    @Transactional(readOnly = true)
    public List<PpeView> recent(int hours) {
        Instant from = clock.instant().minus(Duration.ofHours(Math.max(1, Math.min(hours, 24 * 365))));
        return violations.findByTsGreaterThanEqualOrderByTsDesc(from).stream()
                .map(v -> new PpeView(v.getEventId(), v.getTs().toEpochMilli(), v.getCameraId(), v.getZone(), v.getViolation(),
                        v.getConfidence(), JsonStrings.readList(v.getBbox(), BBOX), v.getSnapshotUrl(), v.getModelVersion()))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<PpeViolationRepository.ZoneCount> heatmap(int days) {
        return violations.countByZoneSince(clock.instant().minus(Duration.ofDays(Math.max(1, Math.min(days, 365)))));
    }
}
