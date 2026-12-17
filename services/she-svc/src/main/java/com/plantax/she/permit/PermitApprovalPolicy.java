package com.plantax.she.permit;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

public final class PermitApprovalPolicy {

    public static final Duration GAS_TEST_VALIDITY = Duration.ofHours(2);

    public record LatestGasTest(boolean passed, Instant measuredAt) {
    }

    public record Conflict(String permitNo, PermitStatus status, String equipmentId) {
    }

    public record Decision(String code, String message, PermitStatus revertTo, Map<String, Object> details) {

        public boolean approved() {
            return code == null;
        }

        static Decision allow() {
            return new Decision(null, null, null, Map.of());
        }
    }

    private PermitApprovalPolicy() {
    }

    public static Decision evaluate(PermitStatus status, LatestGasTest latestGasTest, long verifiedLotoPoints,
            List<Conflict> conflicts, Instant now) {
        if (status == PermitStatus.GAS_TEST_PENDING) {
            return new Decision("GAS_TEST_REQUIRED", "A passing gas test is required before approval", null,
                    Map.of("status", status.name()));
        }
        if (status == PermitStatus.LOTO_PENDING) {
            return new Decision("LOTO_REQUIRED", "LOTO isolation must be verified before approval", null,
                    Map.of("status", status.name()));
        }
        if (status != PermitStatus.APPROVAL_PENDING) {
            return new Decision("INVALID_STATE", "Action APPROVE is not allowed in status " + status, null,
                    Map.of("status", status.name(), "action", PermitAction.APPROVE.name()));
        }
        if (latestGasTest == null) {
            return new Decision("GAS_TEST_REQUIRED", "No gas test has been recorded", PermitStatus.GAS_TEST_PENDING,
                    Map.of("revertedTo", PermitStatus.GAS_TEST_PENDING.name()));
        }
        if (!latestGasTest.passed()) {
            return new Decision("GAS_TEST_REQUIRED", "The latest gas test failed", PermitStatus.GAS_TEST_PENDING,
                    Map.of("revertedTo", PermitStatus.GAS_TEST_PENDING.name(), "measuredAt", latestGasTest.measuredAt().toString()));
        }
        if (latestGasTest.measuredAt().plus(GAS_TEST_VALIDITY).isBefore(now)) {
            return new Decision("GAS_TEST_REQUIRED", "The latest passing gas test is older than 2 hours",
                    PermitStatus.GAS_TEST_PENDING,
                    Map.of("revertedTo", PermitStatus.GAS_TEST_PENDING.name(), "measuredAt", latestGasTest.measuredAt().toString(),
                            "validityHours", GAS_TEST_VALIDITY.toHours()));
        }
        if (verifiedLotoPoints == 0) {
            return new Decision("LOTO_REQUIRED", "No verified LOTO isolation point", PermitStatus.LOTO_PENDING,
                    Map.of("revertedTo", PermitStatus.LOTO_PENDING.name()));
        }
        if (!conflicts.isEmpty()) {
            return new Decision("SIMOPS_CONFLICT", "Overlapping approved or in-progress permit on the same equipment", null,
                    Map.of("conflicts", conflicts.stream()
                            .map(c -> Map.of("permitNo", c.permitNo(), "status", c.status().name(), "equipmentId", c.equipmentId()))
                            .toList()));
        }
        return Decision.allow();
    }
}
