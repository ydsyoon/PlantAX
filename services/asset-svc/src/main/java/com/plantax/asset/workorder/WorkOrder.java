package com.plantax.asset.workorder;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;

@Entity
@Table(name = "WORK_ORDER")
public class WorkOrder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String woNo;

    private String equipmentId;

    private String title;

    private String description;

    @Enumerated(EnumType.STRING)
    private WorkOrderPriority priority;

    @Enumerated(EnumType.STRING)
    @Column(name = "WO_TYPE")
    private WorkOrderType type;

    @Enumerated(EnumType.STRING)
    private WorkOrderStatus status;

    private String failureMode;

    private String requestedBy;

    private String anomalyEventId;

    private Instant failedAt;

    private Instant createdAt;

    private Instant updatedAt;

    private Instant startedAt;

    private Instant completedAt;

    @Version
    private long version;

    protected WorkOrder() {
    }

    public WorkOrder(String woNo, String equipmentId, String title, String description, WorkOrderPriority priority,
            WorkOrderType type, String failureMode, String requestedBy, String anomalyEventId, Instant now) {
        this.woNo = woNo;
        this.equipmentId = equipmentId;
        this.title = title;
        this.description = description;
        this.priority = priority;
        this.type = type;
        this.failureMode = failureMode;
        this.requestedBy = requestedBy;
        this.anomalyEventId = anomalyEventId;
        this.status = WorkOrderStatus.DRAFT;
        this.createdAt = now;
        this.updatedAt = now;
        if (type == WorkOrderType.CM && failureMode != null) {
            this.failedAt = now;
        }
    }

    public WorkOrderStatus apply(WorkOrderAction action, Instant now) {
        WorkOrderStatus previous = status;
        status = WorkOrderStateMachine.next(status, action);
        updatedAt = now;
        if (action == WorkOrderAction.START) {
            startedAt = now;
        } else if (action == WorkOrderAction.COMPLETE) {
            completedAt = now;
        }
        return previous;
    }

    public Long getId() {
        return id;
    }

    public String getWoNo() {
        return woNo;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public WorkOrderPriority getPriority() {
        return priority;
    }

    public WorkOrderType getType() {
        return type;
    }

    public WorkOrderStatus getStatus() {
        return status;
    }

    public String getFailureMode() {
        return failureMode;
    }

    public String getRequestedBy() {
        return requestedBy;
    }

    public String getAnomalyEventId() {
        return anomalyEventId;
    }

    public Instant getFailedAt() {
        return failedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Instant getStartedAt() {
        return startedAt;
    }

    public Instant getCompletedAt() {
        return completedAt;
    }
}
