package com.plantax.she.permit;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class PermitApprovalPolicyTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");
    private static final PermitApprovalPolicy.LatestGasTest FRESH_PASS = new PermitApprovalPolicy.LatestGasTest(true, NOW.minus(Duration.ofMinutes(30)));

    private static PermitApprovalPolicy.Decision decide(PermitStatus status, PermitApprovalPolicy.LatestGasTest gas, long loto,
            List<PermitApprovalPolicy.Conflict> conflicts) {
        return PermitApprovalPolicy.evaluate(status, gas, loto, conflicts, NOW);
    }

    @Test
    void approvesWhenEveryGatePasses() {
        assertThat(decide(PermitStatus.APPROVAL_PENDING, FRESH_PASS, 2, List.of()).approved()).isTrue();
    }

    @Test
    void gasTestRequiredWhenStillPendingWithoutRevert() {
        PermitApprovalPolicy.Decision decision = decide(PermitStatus.GAS_TEST_PENDING, null, 0, List.of());

        assertThat(decision.code()).isEqualTo("GAS_TEST_REQUIRED");
        assertThat(decision.revertTo()).isNull();
    }

    @Test
    void lotoRequiredWhenLotoPending() {
        assertThat(decide(PermitStatus.LOTO_PENDING, FRESH_PASS, 0, List.of()).code()).isEqualTo("LOTO_REQUIRED");
    }

    @Test
    void invalidStateForOtherStatuses() {
        assertThat(decide(PermitStatus.RISK_ASSESSED, FRESH_PASS, 1, List.of()).code()).isEqualTo("INVALID_STATE");
        assertThat(decide(PermitStatus.APPROVED, FRESH_PASS, 1, List.of()).code()).isEqualTo("INVALID_STATE");
        assertThat(decide(PermitStatus.CLOSED, FRESH_PASS, 1, List.of()).code()).isEqualTo("INVALID_STATE");
    }

    @Test
    void missingGasTestRevertsToGasTestPending() {
        PermitApprovalPolicy.Decision decision = decide(PermitStatus.APPROVAL_PENDING, null, 1, List.of());

        assertThat(decision.code()).isEqualTo("GAS_TEST_REQUIRED");
        assertThat(decision.revertTo()).isEqualTo(PermitStatus.GAS_TEST_PENDING);
    }

    @Test
    void failedLatestGasTestRevertsToGasTestPending() {
        PermitApprovalPolicy.Decision decision = decide(PermitStatus.APPROVAL_PENDING,
                new PermitApprovalPolicy.LatestGasTest(false, NOW.minusSeconds(60)), 1, List.of());

        assertThat(decision.code()).isEqualTo("GAS_TEST_REQUIRED");
        assertThat(decision.revertTo()).isEqualTo(PermitStatus.GAS_TEST_PENDING);
    }

    @Test
    void gasTestOlderThanTwoHoursRevertsToGasTestPending() {
        PermitApprovalPolicy.Decision stale = decide(PermitStatus.APPROVAL_PENDING,
                new PermitApprovalPolicy.LatestGasTest(true, NOW.minus(Duration.ofMinutes(121))), 1, List.of());
        PermitApprovalPolicy.Decision boundary = decide(PermitStatus.APPROVAL_PENDING,
                new PermitApprovalPolicy.LatestGasTest(true, NOW.minus(Duration.ofHours(2))), 1, List.of());

        assertThat(stale.code()).isEqualTo("GAS_TEST_REQUIRED");
        assertThat(stale.revertTo()).isEqualTo(PermitStatus.GAS_TEST_PENDING);
        assertThat(boundary.approved()).isTrue();
    }

    @Test
    void lotoRequiredWhenNoVerifiedPoints() {
        PermitApprovalPolicy.Decision decision = decide(PermitStatus.APPROVAL_PENDING, FRESH_PASS, 0, List.of());

        assertThat(decision.code()).isEqualTo("LOTO_REQUIRED");
        assertThat(decision.revertTo()).isEqualTo(PermitStatus.LOTO_PENDING);
    }

    @Test
    void simopsConflictBlocksApprovalWithDetails() {
        PermitApprovalPolicy.Decision decision = decide(PermitStatus.APPROVAL_PENDING, FRESH_PASS, 1,
                List.of(new PermitApprovalPolicy.Conflict("PTW-2026-0001", PermitStatus.IN_PROGRESS, "P-101")));

        assertThat(decision.code()).isEqualTo("SIMOPS_CONFLICT");
        assertThat(decision.revertTo()).isNull();
        assertThat(decision.details()).containsKey("conflicts");
    }
}
