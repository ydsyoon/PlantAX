package com.plantax.asset.workorder;

import com.plantax.common.web.ApiException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;

public final class WorkOrderStateMachine {

    public static final Set<String> APPROVER_ROLES = Set.of("MAINTAINER", "ADMIN");

    private static final Map<WorkOrderStatus, Map<WorkOrderAction, WorkOrderStatus>> TRANSITIONS = new EnumMap<>(WorkOrderStatus.class);

    static {
        for (WorkOrderStatus status : WorkOrderStatus.values()) {
            TRANSITIONS.put(status, new EnumMap<>(WorkOrderAction.class));
        }
        allow(WorkOrderStatus.DRAFT, WorkOrderAction.SUBMIT, WorkOrderStatus.REQUESTED);
        allow(WorkOrderStatus.DRAFT, WorkOrderAction.CANCEL, WorkOrderStatus.CANCELLED);
        allow(WorkOrderStatus.REQUESTED, WorkOrderAction.PLAN, WorkOrderStatus.PLANNED);
        allow(WorkOrderStatus.REQUESTED, WorkOrderAction.REJECT, WorkOrderStatus.REJECTED);
        allow(WorkOrderStatus.REQUESTED, WorkOrderAction.CANCEL, WorkOrderStatus.CANCELLED);
        allow(WorkOrderStatus.PLANNED, WorkOrderAction.APPROVE, WorkOrderStatus.APPROVED);
        allow(WorkOrderStatus.PLANNED, WorkOrderAction.REJECT, WorkOrderStatus.REJECTED);
        allow(WorkOrderStatus.PLANNED, WorkOrderAction.CANCEL, WorkOrderStatus.CANCELLED);
        allow(WorkOrderStatus.APPROVED, WorkOrderAction.START, WorkOrderStatus.IN_PROGRESS);
        allow(WorkOrderStatus.APPROVED, WorkOrderAction.CANCEL, WorkOrderStatus.CANCELLED);
        allow(WorkOrderStatus.IN_PROGRESS, WorkOrderAction.COMPLETE, WorkOrderStatus.COMPLETED);
        allow(WorkOrderStatus.COMPLETED, WorkOrderAction.EVALUATE, WorkOrderStatus.EVALUATED);
    }

    private WorkOrderStateMachine() {
    }

    private static void allow(WorkOrderStatus from, WorkOrderAction action, WorkOrderStatus to) {
        TRANSITIONS.get(from).put(action, to);
    }

    public static List<WorkOrderAction> allowedActions(WorkOrderStatus status) {
        return List.copyOf(TRANSITIONS.get(status).keySet());
    }

    public static WorkOrderStatus next(WorkOrderStatus current, WorkOrderAction action) {
        WorkOrderStatus target = TRANSITIONS.get(current).get(action);
        if (target == null) {
            throw new ApiException(HttpStatus.CONFLICT, "INVALID_STATE",
                    "Action %s is not allowed in status %s".formatted(action, current),
                    Map.of("status", current.name(), "action", action.name(),
                            "allowedActions", allowedActions(current).stream().map(Enum::name).toList()));
        }
        return target;
    }

    public static boolean requiresApproverRole(WorkOrderAction action) {
        return action == WorkOrderAction.APPROVE;
    }
}
