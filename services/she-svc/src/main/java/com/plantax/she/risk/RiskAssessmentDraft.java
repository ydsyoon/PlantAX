package com.plantax.she.risk;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.time.Instant;
import java.util.List;

public record RiskAssessmentDraft(
        List<String> hazards,
        List<String> controls,
        List<String> requiredPpe,
        boolean gasTestRequired,
        List<Source> sources,
        String model,
        Instant generatedAt) {

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Source(String docId, String title, String chunkId) {
    }
}
