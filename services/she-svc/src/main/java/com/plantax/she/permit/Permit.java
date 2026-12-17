package com.plantax.she.permit;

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
@Table(name = "PERMIT")
public class Permit {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String permitNo;

    private String equipmentId;

    @Enumerated(EnumType.STRING)
    private WorkType workType;

    private String description;

    @Enumerated(EnumType.STRING)
    private PermitStatus status;

    private String requestedBy;

    private Instant plannedStart;

    private Instant plannedEnd;

    private String workOrderNo;

    private String processInstanceKey;

    private Instant createdAt;

    private Instant updatedAt;

    @Version
    private long version;

    protected Permit() {
    }

    public Permit(String permitNo, String equipmentId, WorkType workType, String description, String requestedBy,
            Instant plannedStart, Instant plannedEnd, String workOrderNo, Instant now) {
        this.permitNo = permitNo;
        this.equipmentId = equipmentId;
        this.workType = workType;
        this.description = description;
        this.requestedBy = requestedBy;
        this.plannedStart = plannedStart;
        this.plannedEnd = plannedEnd;
        this.workOrderNo = workOrderNo;
        this.status = PermitStatus.REQUESTED;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public PermitStatus moveTo(PermitStatus next, Instant now) {
        PermitStatus previous = status;
        status = next;
        updatedAt = now;
        return previous;
    }

    public void attachProcessInstance(String key) {
        this.processInstanceKey = key;
    }

    public boolean overlaps(Instant start, Instant end) {
        return plannedStart.isBefore(end) && start.isBefore(plannedEnd);
    }

    public Long getId() {
        return id;
    }

    public String getPermitNo() {
        return permitNo;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public WorkType getWorkType() {
        return workType;
    }

    public String getDescription() {
        return description;
    }

    public PermitStatus getStatus() {
        return status;
    }

    public String getRequestedBy() {
        return requestedBy;
    }

    public Instant getPlannedStart() {
        return plannedStart;
    }

    public Instant getPlannedEnd() {
        return plannedEnd;
    }

    public String getWorkOrderNo() {
        return workOrderNo;
    }

    public String getProcessInstanceKey() {
        return processInstanceKey;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
