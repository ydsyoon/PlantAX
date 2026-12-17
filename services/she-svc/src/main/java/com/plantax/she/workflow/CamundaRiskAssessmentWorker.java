package com.plantax.she.workflow;

import com.plantax.she.risk.RiskAssessmentDraft;
import io.camunda.client.annotation.JobWorker;
import io.camunda.client.annotation.Variable;
import java.util.Map;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "plantax.camunda.enabled", havingValue = "true")
public class CamundaRiskAssessmentWorker {

    private final RiskAssessmentRunner runner;

    public CamundaRiskAssessmentWorker(RiskAssessmentRunner runner) {
        this.runner = runner;
    }

    @JobWorker(type = PermitMessages.RISK_ASSESSMENT_JOB, timeout = 180_000L)
    public Map<String, Object> assessRisk(@Variable(name = "permitNo") String permitNo) {
        RiskAssessmentDraft draft = runner.run(permitNo);
        return Map.of("riskModel", draft.model(), "gasTestRequired", draft.gasTestRequired(), "hazardCount", draft.hazards().size());
    }
}
