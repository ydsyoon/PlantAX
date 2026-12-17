package com.plantax.she.permit;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import com.plantax.she.risk.RiskAssessmentDraft;
import java.time.Instant;
import java.util.List;

public final class PermitViews {

    private PermitViews() {
    }

    public record CreateRequest(
            @NotBlank @Size(max = 32) String equipmentId,
            @NotNull WorkType workType,
            @Size(max = 1300) String description,
            String plannedStart,
            String plannedEnd,
            @Size(max = 20) String workOrderNo) {
    }

    public record GasTestRequest(
            @NotNull @PositiveOrZero Double h2sPpm,
            @NotNull @PositiveOrZero Double lelPct,
            @NotNull @PositiveOrZero Double o2Pct,
            @Size(max = 64) String measuredBy,
            @Size(max = 32) String detectorId) {
    }

    public record LotoPointRequest(
            @NotBlank @Size(max = 64) String tag,
            @NotNull LotoPoint.IsolationType isolationType,
            @NotBlank @Size(max = 32) String lockNo) {
    }

    public record LotoRequest(@NotEmpty List<@Valid LotoPointRequest> points, @Size(max = 64) String verifiedBy) {
    }

    public record ReasonRequest(@Size(max = 1000) String reason) {
    }

    public record RiskAssessmentView(
            List<String> hazards,
            List<String> controls,
            List<String> requiredPpe,
            List<RiskAssessmentDraft.Source> sources,
            String model,
            Instant generatedAt,
            boolean confirmed,
            String confirmedBy,
            Instant confirmedAt,
            boolean gasTestRequired) {
    }

    public record GasTestView(
            Long id,
            double h2sPpm,
            double lelPct,
            double o2Pct,
            String result,
            List<String> violations,
            String measuredBy,
            String detectorId,
            Instant measuredAt) {

        static GasTestView of(GasTest test) {
            return new GasTestView(test.getId(), test.getH2sPpm(), test.getLelPct(), test.getO2Pct(), test.getResult(),
                    test.violationList(), test.getMeasuredBy(), test.getDetectorId(), test.getMeasuredAt());
        }
    }

    public record LotoPointView(String tag, LotoPoint.IsolationType isolationType, String lockNo, String verifiedBy, Instant verifiedAt) {
    }

    public record HistoryView(String from, String to, String by, Instant at, String comment) {
    }

    public record PermitView(
            String permitNo,
            String equipmentId,
            WorkType workType,
            String description,
            PermitStatus status,
            String requestedBy,
            Instant plannedStart,
            Instant plannedEnd,
            String workOrderNo,
            RiskAssessmentView riskAssessment,
            List<GasTestView> gasTests,
            List<LotoPointView> lotoPoints,
            List<PermitApprovalPolicy.Conflict> simopsConflicts,
            List<HistoryView> history,
            List<PermitAction> allowedActions,
            String processInstanceKey,
            Instant createdAt,
            Instant updatedAt) {
    }
}
