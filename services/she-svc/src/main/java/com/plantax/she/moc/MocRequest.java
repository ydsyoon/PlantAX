package com.plantax.she.moc;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "MOC_REQUEST")
public class MocRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String mocNo;

    private String title;

    private String equipmentId;

    @Enumerated(EnumType.STRING)
    private ChangeType changeType;

    @Column(name = "BEFORE_VALUE")
    private String before;

    @Column(name = "AFTER_VALUE")
    private String after;

    private String reason;

    private String setpointTag;

    @Enumerated(EnumType.STRING)
    private MocStatus status;

    private String requestedBy;

    private String approvedBy;

    private Instant approvedAt;

    private boolean applied;

    private String applyResult;

    private String processInstanceKey;

    private Instant createdAt;

    protected MocRequest() {
    }

    public MocRequest(String mocNo, String title, String equipmentId, ChangeType changeType, String before, String after,
            String reason, String setpointTag, String requestedBy, Instant createdAt) {
        this.mocNo = mocNo;
        this.title = title;
        this.equipmentId = equipmentId;
        this.changeType = changeType;
        this.before = before;
        this.after = after;
        this.reason = reason;
        this.setpointTag = setpointTag;
        this.requestedBy = requestedBy;
        this.createdAt = createdAt;
        this.status = MocStatus.REQUESTED;
    }

    public void decide(MocStatus decision, String by, Instant at) {
        this.status = decision;
        this.approvedBy = by;
        this.approvedAt = at;
    }

    public void recordApplication(boolean success, String result) {
        this.applied = success;
        this.applyResult = result;
    }

    public void attachProcessInstance(String key) {
        this.processInstanceKey = key;
    }

    public Long getId() {
        return id;
    }

    public String getMocNo() {
        return mocNo;
    }

    public String getTitle() {
        return title;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public ChangeType getChangeType() {
        return changeType;
    }

    public String getBefore() {
        return before;
    }

    public String getAfter() {
        return after;
    }

    public String getReason() {
        return reason;
    }

    public String getSetpointTag() {
        return setpointTag;
    }

    public MocStatus getStatus() {
        return status;
    }

    public String getRequestedBy() {
        return requestedBy;
    }

    public String getApprovedBy() {
        return approvedBy;
    }

    public Instant getApprovedAt() {
        return approvedAt;
    }

    public boolean isApplied() {
        return applied;
    }

    public String getApplyResult() {
        return applyResult;
    }

    public String getProcessInstanceKey() {
        return processInstanceKey;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
