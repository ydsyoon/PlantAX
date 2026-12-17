package com.plantax.she.permit;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "LOTO_POINT")
public class LotoPoint {

    public enum IsolationType {
        VALVE,
        ELECTRICAL,
        BLIND
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long permitId;

    private String tag;

    @Enumerated(EnumType.STRING)
    private IsolationType isolationType;

    private String lockNo;

    private String verifiedBy;

    private Instant verifiedAt;

    protected LotoPoint() {
    }

    public LotoPoint(Long permitId, String tag, IsolationType isolationType, String lockNo, String verifiedBy, Instant verifiedAt) {
        this.permitId = permitId;
        this.tag = tag;
        this.isolationType = isolationType;
        this.lockNo = lockNo;
        this.verifiedBy = verifiedBy;
        this.verifiedAt = verifiedAt;
    }

    public Long getId() {
        return id;
    }

    public Long getPermitId() {
        return permitId;
    }

    public String getTag() {
        return tag;
    }

    public IsolationType getIsolationType() {
        return isolationType;
    }

    public String getLockNo() {
        return lockNo;
    }

    public String getVerifiedBy() {
        return verifiedBy;
    }

    public Instant getVerifiedAt() {
        return verifiedAt;
    }
}
