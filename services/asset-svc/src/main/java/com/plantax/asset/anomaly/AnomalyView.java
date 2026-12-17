package com.plantax.asset.anomaly;

import com.plantax.asset.equipment.Severity;
import java.util.List;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

public record AnomalyView(
        String eventId,
        long ts,
        Double simClockH,
        String equipmentId,
        double score,
        Double threshold,
        Severity severity,
        Double rulHours,
        List<AnomalyMessage.Contribution> contributions,
        String modelVersion,
        String workOrderNo) {

    private static final TypeReference<List<AnomalyMessage.Contribution>> CONTRIBUTIONS = new TypeReference<>() {
    };

    public static AnomalyView of(AnomalyEvent event, JsonMapper json) {
        return new AnomalyView(event.getEventId(), event.getTs().toEpochMilli(), event.getSimClockH(), event.getEquipmentId(),
                event.getScore(), event.getThreshold(), event.getSeverity(), event.getRulHours(),
                readContributions(event.getContributions(), json), event.getModelVersion(), event.getWorkOrderNo());
    }

    private static List<AnomalyMessage.Contribution> readContributions(String stored, JsonMapper json) {
        if (stored == null || stored.isBlank()) {
            return List.of();
        }
        try {
            return json.readValue(stored, CONTRIBUTIONS);
        } catch (JacksonException unreadable) {
            return List.of();
        }
    }
}
