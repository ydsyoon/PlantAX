package com.plantax.she.permit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "PERMIT_HISTORY")
public class PermitHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long permitId;

    private String fromStatus;

    private String toStatus;

    private String changedBy;

    private Instant changedAt;

    @Column(name = "COMMENT_TEXT")
    private String comment;

    protected PermitHistory() {
    }

    public PermitHistory(Long permitId, PermitStatus from, PermitStatus to, String changedBy, Instant changedAt, String comment) {
        this.permitId = permitId;
        this.fromStatus = from == null ? null : from.name();
        this.toStatus = to.name();
        this.changedBy = changedBy;
        this.changedAt = changedAt;
        this.comment = comment;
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
