package com.plantax.asset.anomaly;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.plantax.asset.equipment.Severity;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
public record AnomalyMessage(
        String eventId,
        Long ts,
        Double simClockH,
        String equipmentId,
        Double score,
        Double threshold,
        Severity severity,
        Double rulHours,
        List<Contribution> contributions,
        String modelVersion) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Contribution(String tag, Double value) {
    }

    public List<Contribution> contributionsOrEmpty() {
        return contributions == null ? List.of() : contributions;
    }
}
