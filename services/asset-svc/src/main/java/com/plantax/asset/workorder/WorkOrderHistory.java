package com.plantax.asset.workorder;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "WORK_ORDER_HISTORY")
public class WorkOrderHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long workOrderId;

    private String action;

    private String fromStatus;

    private String toStatus;

    private String changedBy;

    private Instant changedAt;

    @Column(name = "COMMENT_TEXT")
    private String comment;

    protected WorkOrderHistory() {
    }

    public WorkOrderHistory(Long workOrderId, String action, WorkOrderStatus fromStatus, WorkOrderStatus toStatus,
            String changedBy, Instant changedAt, String comment) {
        this.workOrderId = workOrderId;
        this.action = action;
        this.fromStatus = fromStatus == null ? null : fromStatus.name();
        this.toStatus = toStatus.name();
        this.changedBy = changedBy;
        this.changedAt = changedAt;
        this.comment = comment;
    }

    public Long getId() {
        return id;
    }

    public Long getWorkOrderId() {
        return workOrderId;
    }

    public String getAction() {
        return action;
    }

    public String getFromStatus() {
        return fromStatus;
    }

    public String getToStatus() {
        return toStatus;
    }

    public String getChangedBy() {
        return changedBy;
    }

    public Instant getChangedAt() {
        return changedAt;
    }

    public String getComment() {
        return comment;
    }
}
