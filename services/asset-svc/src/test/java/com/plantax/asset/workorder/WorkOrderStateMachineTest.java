package com.plantax.asset.workorder;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.plantax.common.web.ApiException;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.HttpStatus;

class WorkOrderStateMachineTest {

    @ParameterizedTest
    @CsvSource({
            "DRAFT, SUBMIT, REQUESTED",
            "DRAFT, CANCEL, CANCELLED",
            "REQUESTED, PLAN, PLANNED",
            "REQUESTED, REJECT, REJECTED",
            "REQUESTED, CANCEL, CANCELLED",
            "PLANNED, APPROVE, APPROVED",
            "PLANNED, REJECT, REJECTED",
            "PLANNED, CANCEL, CANCELLED",
            "APPROVED, START, IN_PROGRESS",
            "APPROVED, CANCEL, CANCELLED",
            "IN_PROGRESS, COMPLETE, COMPLETED",
            "COMPLETED, EVALUATE, EVALUATED"
    })
    void allowsSpecifiedTransitions(WorkOrderStatus from, WorkOrderAction action, WorkOrderStatus to) {
        assertThat(WorkOrderStateMachine.next(from, action)).isEqualTo(to);
        assertThat(WorkOrderStateMachine.allowedActions(from)).contains(action);
    }

    @ParameterizedTest
    @CsvSource({
            "DRAFT, APPROVE",
            "DRAFT, START",
            "REQUESTED, START",
            "PLANNED, COMPLETE",
            "IN_PROGRESS, CANCEL",
            "COMPLETED, REJECT",
            "EVALUATED, CANCEL",
            "REJECTED, SUBMIT",
            "CANCELLED, SUBMIT"
    })
    void rejectsOtherTransitionsWithInvalidState(WorkOrderStatus from, WorkOrderAction action) {
        assertThatThrownBy(() -> WorkOrderStateMachine.next(from, action))
                .isInstanceOfSatisfying(ApiException.class, ex -> {
                    assertThat(ex.status()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(ex.code()).isEqualTo("INVALID_STATE");
                    assertThat(ex.details()).containsEntry("status", from.name());
                });
    }

    @Test
    void terminalStatesHaveNoActions() {
        assertThat(WorkOrderStateMachine.allowedActions(WorkOrderStatus.EVALUATED)).isEmpty();
        assertThat(WorkOrderStateMachine.allowedActions(WorkOrderStatus.REJECTED)).isEmpty();
        assertThat(WorkOrderStateMachine.allowedActions(WorkOrderStatus.CANCELLED)).isEmpty();
    }

    @Test
    void onlyApproveRequiresMaintainerRole() {
        for (WorkOrderAction action : WorkOrderAction.values()) {
            assertThat(WorkOrderStateMachine.requiresApproverRole(action)).isEqualTo(action == WorkOrderAction.APPROVE);
        }
    }

    @Test
    void entityRecordsStartAndCompletionTimes() {
        Instant created = Instant.parse("2026-12-01T00:00:00Z");
        WorkOrder order = new WorkOrder("WO-2026-0100", "P-101", "t", "d", WorkOrderPriority.P2, WorkOrderType.PDM, null,
                "mt1", null, created);
        order.apply(WorkOrderAction.SUBMIT, created.plusSeconds(60));
        order.apply(WorkOrderAction.PLAN, created.plusSeconds(120));
        order.apply(WorkOrderAction.APPROVE, created.plusSeconds(180));
        WorkOrderStatus previous = order.apply(WorkOrderAction.START, created.plusSeconds(240));
        order.apply(WorkOrderAction.COMPLETE, created.plusSeconds(3840));

        assertThat(previous).isEqualTo(WorkOrderStatus.APPROVED);
        assertThat(order.getStatus()).isEqualTo(WorkOrderStatus.COMPLETED);
        assertThat(order.getStartedAt()).isEqualTo(created.plusSeconds(240));
        assertThat(order.getCompletedAt()).isEqualTo(created.plusSeconds(3840));
        assertThat(order.getStatus().isOpen()).isFalse();
    }
}
