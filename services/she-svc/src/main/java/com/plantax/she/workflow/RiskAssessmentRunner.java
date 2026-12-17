package com.plantax.she.workflow;

import com.plantax.she.permit.Permit;
import com.plantax.she.permit.PermitService;
import com.plantax.she.risk.RiskAssessmentDraft;
import com.plantax.she.risk.RiskAssessmentGenerator;
import org.springframework.stereotype.Component;

@Component
public class RiskAssessmentRunner {

    private final PermitService permits;
    private final RiskAssessmentGenerator generator;

    public RiskAssessmentRunner(PermitService permits, RiskAssessmentGenerator generator) {
        this.permits = permits;
        this.generator = generator;
    }

    public RiskAssessmentDraft run(String permitNo) {
        Permit permit = permits.snapshot(permitNo);
        RiskAssessmentDraft draft = generator.generate(permit.getEquipmentId(), permit.getWorkType(), permit.getDescription());
        permits.applyRiskAssessment(permitNo, draft);
        return draft;
    }
}
