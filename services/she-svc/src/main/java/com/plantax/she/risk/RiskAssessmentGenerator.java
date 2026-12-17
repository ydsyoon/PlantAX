package com.plantax.she.risk;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.plantax.she.permit.WorkType;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class RiskAssessmentGenerator {

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RagRiskResponse(List<String> hazards, List<String> controls, List<String> requiredPpe, Boolean gasTestRequired,
            List<RiskAssessmentDraft.Source> sources, String model) {
    }

    private static final Logger log = LoggerFactory.getLogger(RiskAssessmentGenerator.class);

    private final RestClient rag;
    private final Clock clock;

    public RiskAssessmentGenerator(@Qualifier("ragRestClient") RestClient rag, Clock clock) {
        this.rag = rag;
        this.clock = clock;
    }

    public RiskAssessmentDraft generate(String equipmentId, WorkType workType, String description) {
        try {
            RagRiskResponse response = rag.post()
                    .uri("/api/ai/rag/ptw-risk")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of("equipmentId", equipmentId, "workType", workType.name(), "description", description == null ? "" : description))
                    .retrieve()
                    .body(RagRiskResponse.class);
            if (response == null || response.hazards() == null || response.hazards().isEmpty()) {
                log.warn("ai-rag returned an empty risk assessment; using template for {}", workType);
                return RiskTemplates.forWorkType(workType, clock.instant());
            }
            return new RiskAssessmentDraft(response.hazards(), orEmpty(response.controls()), orEmpty(response.requiredPpe()),
                    response.gasTestRequired() == null || response.gasTestRequired(), orEmpty(response.sources()),
                    response.model() == null ? "unknown" : response.model(), clock.instant());
        } catch (RuntimeException unavailable) {
            log.warn("ai-rag risk assessment unavailable ({}); using template for {}", unavailable.getMessage(), workType);
            return RiskTemplates.forWorkType(workType, clock.instant());
        }
    }

    private static <T> List<T> orEmpty(List<T> values) {
        return values == null ? List.of() : values;
    }
}
