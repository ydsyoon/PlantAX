package com.plantax.asset.workorder;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;

public final class WorkOrderViews {

    private WorkOrderViews() {
    }

    public record CreateRequest(
            @NotBlank String equipmentId,
            @NotBlank @Size(max = 300) String title,
            @Size(max = 1300) String description,
            @NotNull WorkOrderPriority priority,
            @NotNull WorkOrderType type,
            @Size(max = 8) String failureMode) {
    }

    public record TransitionRequest(@NotNull WorkOrderAction action, @Size(max = 1000) String comment) {
    }

    public record HistoryEntry(String action, String from, String to, String by, Instant at, String comment) {
    }

    public record WorkOrderView(
            String woNo,
            String equipmentId,
            String title,
            String description,
            WorkOrderPriority priority,
            WorkOrderType type,
            WorkOrderStatus status,
            String failureMode,
            String requestedBy,
            String anomalyEventId,
            Instant createdAt,
            Instant updatedAt,
            Instant startedAt,
            Instant completedAt,
            List<WorkOrderAction> allowedActions,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<HistoryEntry> history) {
    }

    public static WorkOrderView of(WorkOrder order, List<HistoryEntry> history) {
        return new WorkOrderView(order.getWoNo(), order.getEquipmentId(), order.getTitle(), order.getDescription(),
                order.getPriority(), order.getType(), order.getStatus(), order.getFailureMode(), order.getRequestedBy(),
                order.getAnomalyEventId(), order.getCreatedAt(), order.getUpdatedAt(), order.getStartedAt(),
                order.getCompletedAt(), WorkOrderStateMachine.allowedActions(order.getStatus()), history);
    }

    public static HistoryEntry of(WorkOrderHistory entry) {
        return new HistoryEntry(entry.getAction(), entry.getFromStatus(), entry.getToStatus(), entry.getChangedBy(),
                entry.getChangedAt(), entry.getComment());
    }
}
