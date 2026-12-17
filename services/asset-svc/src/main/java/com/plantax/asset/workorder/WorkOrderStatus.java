package com.plantax.asset.workorder;

import java.util.EnumSet;
import java.util.Set;

public enum WorkOrderStatus {
    DRAFT,
    REQUESTED,
    PLANNED,
    APPROVED,
    IN_PROGRESS,
    COMPLETED,
    EVALUATED,
    REJECTED,
    CANCELLED;

    private static final Set<WorkOrderStatus> OPEN = EnumSet.of(DRAFT, REQUESTED, PLANNED, APPROVED, IN_PROGRESS);

    public boolean isOpen() {
        return OPEN.contains(this);
    }

    public static Set<WorkOrderStatus> openStatuses() {
        return EnumSet.copyOf(OPEN);
    }
}
