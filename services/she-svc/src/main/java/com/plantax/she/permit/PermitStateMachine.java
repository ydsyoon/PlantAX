package com.plantax.she.permit;

import com.plantax.common.web.ApiException;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;

public final class PermitStateMachine {

    private static final Map<PermitStatus, List<PermitAction>> ALLOWED = new EnumMap<>(PermitStatus.class);

    static {
        ALLOWED.put(PermitStatus.REQUESTED, List.of(PermitAction.REJECT, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.RISK_ASSESSED, List.of(PermitAction.CONFIRM_RISK, PermitAction.REJECT, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.GAS_TEST_PENDING, List.of(PermitAction.GAS_TEST, PermitAction.REJECT, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.LOTO_PENDING, List.of(PermitAction.LOTO, PermitAction.REJECT, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.APPROVAL_PENDING, List.of(PermitAction.GAS_TEST, PermitAction.APPROVE, PermitAction.REJECT, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.APPROVED, List.of(PermitAction.START, PermitAction.CANCEL));
        ALLOWED.put(PermitStatus.IN_PROGRESS, List.of(PermitAction.CLOSE));
        ALLOWED.put(PermitStatus.CLOSED, List.of());
        ALLOWED.put(PermitStatus.REJECTED, List.of());
        ALLOWED.put(PermitStatus.CANCELLED, List.of());
    }

    private PermitStateMachine() {
    }

    public static List<PermitAction> allowedActions(PermitStatus status) {
        return ALLOWED.get(status);
    }

    public static void require(PermitStatus status, PermitAction action) {
        if (!ALLOWED.get(status).contains(action)) {
            throw invalidState(status, action);
        }
    }

    public static ApiException invalidState(PermitStatus status, PermitAction action) {
        return new ApiException(HttpStatus.CONFLICT, "INVALID_STATE",
                "Action %s is not allowed in status %s".formatted(action, status),
                Map.of("status", status.name(), "action", action.name(),
                        "allowedActions", allowedActions(status).stream().map(Enum::name).toList()));
    }

    public static PermitStatus target(PermitStatus status, PermitAction action) {
        require(status, action);
        return switch (action) {
            case CONFIRM_RISK -> PermitStatus.GAS_TEST_PENDING;
            case LOTO -> PermitStatus.APPROVAL_PENDING;
            case APPROVE -> PermitStatus.APPROVED;
            case REJECT -> PermitStatus.REJECTED;
            case START -> PermitStatus.IN_PROGRESS;
            case CLOSE -> PermitStatus.CLOSED;
            case CANCEL -> PermitStatus.CANCELLED;
            case GAS_TEST -> throw new IllegalStateException("Gas test target depends on the measurement result");
        };
    }

    public static PermitStatus afterGasTest(PermitStatus status, boolean passed, boolean lotoVerified) {
        require(status, PermitAction.GAS_TEST);
        if (!passed) {
            return PermitStatus.GAS_TEST_PENDING;
        }
        if (status == PermitStatus.APPROVAL_PENDING) {
            return PermitStatus.APPROVAL_PENDING;
        }
        return lotoVerified ? PermitStatus.APPROVAL_PENDING : PermitStatus.LOTO_PENDING;
    }
}
