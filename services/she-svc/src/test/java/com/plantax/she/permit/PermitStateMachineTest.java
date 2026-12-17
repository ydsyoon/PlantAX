package com.plantax.she.permit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.plantax.common.web.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;

class PermitStateMachineTest {

    @Test
    void allowedActionsFollowTheSpecifiedFlow() {
        assertThat(PermitStateMachine.allowedActions(PermitStatus.REQUESTED)).containsExactly(PermitAction.REJECT, PermitAction.CANCEL);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.RISK_ASSESSED)).contains(PermitAction.CONFIRM_RISK);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.GAS_TEST_PENDING)).contains(PermitAction.GAS_TEST).doesNotContain(PermitAction.APPROVE);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.LOTO_PENDING)).contains(PermitAction.LOTO).doesNotContain(PermitAction.APPROVE);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.APPROVAL_PENDING)).contains(PermitAction.APPROVE, PermitAction.GAS_TEST, PermitAction.REJECT);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.APPROVED)).containsExactly(PermitAction.START, PermitAction.CANCEL);
        assertThat(PermitStateMachine.allowedActions(PermitStatus.IN_PROGRESS)).containsExactly(PermitAction.CLOSE);
    }

    @ParameterizedTest
    @EnumSource(value = PermitStatus.class, names = {"CLOSED", "REJECTED", "CANCELLED"})
    void terminalStatusesAllowNothing(PermitStatus status) {
        assertThat(status.isTerminal()).isTrue();
        assertThat(PermitStateMachine.allowedActions(status)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({
            "RISK_ASSESSED, CONFIRM_RISK, GAS_TEST_PENDING",
            "LOTO_PENDING, LOTO, APPROVAL_PENDING",
            "APPROVAL_PENDING, APPROVE, APPROVED",
            "APPROVED, START, IN_PROGRESS",
            "IN_PROGRESS, CLOSE, CLOSED",
            "REQUESTED, REJECT, REJECTED",
            "APPROVAL_PENDING, REJECT, REJECTED",
            "REQUESTED, CANCEL, CANCELLED",
            "APPROVED, CANCEL, CANCELLED"
    })
    void transitions(PermitStatus from, PermitAction action, PermitStatus to) {
        assertThat(PermitStateMachine.target(from, action)).isEqualTo(to);
    }

    @ParameterizedTest
    @CsvSource({
            "REQUESTED, CONFIRM_RISK",
            "RISK_ASSESSED, GAS_TEST",
            "GAS_TEST_PENDING, LOTO",
            "APPROVED, CLOSE",
            "IN_PROGRESS, CANCEL",
            "CLOSED, START",
            "REJECTED, APPROVE"
    })
    void invalidActionsAreRejectedWithInvalidState(PermitStatus from, PermitAction action) {
        assertThatThrownBy(() -> PermitStateMachine.target(from, action))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.code()).isEqualTo("INVALID_STATE");
                    assertThat(ex.status().value()).isEqualTo(409);
                });
    }

    @Test
    void gasTestOutcomes() {
        assertThat(PermitStateMachine.afterGasTest(PermitStatus.GAS_TEST_PENDING, true, false)).isEqualTo(PermitStatus.LOTO_PENDING);
        assertThat(PermitStateMachine.afterGasTest(PermitStatus.GAS_TEST_PENDING, true, true)).isEqualTo(PermitStatus.APPROVAL_PENDING);
        assertThat(PermitStateMachine.afterGasTest(PermitStatus.GAS_TEST_PENDING, false, false)).isEqualTo(PermitStatus.GAS_TEST_PENDING);
        assertThat(PermitStateMachine.afterGasTest(PermitStatus.APPROVAL_PENDING, true, true)).isEqualTo(PermitStatus.APPROVAL_PENDING);
        assertThat(PermitStateMachine.afterGasTest(PermitStatus.APPROVAL_PENDING, false, true)).isEqualTo(PermitStatus.GAS_TEST_PENDING);
        assertThatThrownBy(() -> PermitStateMachine.afterGasTest(PermitStatus.LOTO_PENDING, true, false))
                .isInstanceOfSatisfying(ApiException.class, ex -> assertThat(ex.code()).isEqualTo("INVALID_STATE"));
    }
}
