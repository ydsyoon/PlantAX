package com.plantax.she.workflow;

import static org.assertj.core.api.Assertions.assertThat;

import com.plantax.she.permit.PermitStatus;
import org.junit.jupiter.api.Test;

class PermitMessagesTest {

    @Test
    void mapsTransitionsToBpmnMessages() {
        assertThat(PermitMessages.forTransition(PermitStatus.RISK_ASSESSED, PermitStatus.GAS_TEST_PENDING)).contains("ptw-risk-confirmed");
        assertThat(PermitMessages.forTransition(PermitStatus.GAS_TEST_PENDING, PermitStatus.LOTO_PENDING)).contains("ptw-gas-test-passed");
        assertThat(PermitMessages.forTransition(PermitStatus.GAS_TEST_PENDING, PermitStatus.APPROVAL_PENDING)).contains("ptw-gas-test-passed");
        assertThat(PermitMessages.forTransition(PermitStatus.LOTO_PENDING, PermitStatus.APPROVAL_PENDING)).contains("ptw-loto-verified");
        assertThat(PermitMessages.forTransition(PermitStatus.APPROVAL_PENDING, PermitStatus.GAS_TEST_PENDING)).contains("ptw-gas-test-required");
        assertThat(PermitMessages.forTransition(PermitStatus.APPROVAL_PENDING, PermitStatus.APPROVED)).contains("ptw-approved");
        assertThat(PermitMessages.forTransition(PermitStatus.IN_PROGRESS, PermitStatus.CLOSED)).contains("ptw-closed");
        assertThat(PermitMessages.forTransition(PermitStatus.LOTO_PENDING, PermitStatus.REJECTED)).contains("ptw-rejected");
        assertThat(PermitMessages.forTransition(PermitStatus.APPROVED, PermitStatus.CANCELLED)).contains("ptw-cancelled");
        assertThat(PermitMessages.forTransition(PermitStatus.REQUESTED, PermitStatus.RISK_ASSESSED)).isEmpty();
        assertThat(PermitMessages.forTransition(PermitStatus.APPROVED, PermitStatus.IN_PROGRESS)).isEmpty();
        assertThat(PermitMessages.forTransition(null, PermitStatus.REQUESTED)).isEmpty();
    }
}
