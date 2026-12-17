package com.plantax.she.permit;

import java.util.EnumSet;
import java.util.Set;

public enum PermitStatus {
    REQUESTED,
    RISK_ASSESSED,
    GAS_TEST_PENDING,
    LOTO_PENDING,
    APPROVAL_PENDING,
    APPROVED,
    IN_PROGRESS,
    CLOSED,
    REJECTED,
    CANCELLED;

    public static final Set<PermitStatus> ACTIVE_WORK = EnumSet.of(APPROVED, IN_PROGRESS);

    public boolean isTerminal() {
        return this == CLOSED || this == REJECTED || this == CANCELLED;
    }
}
