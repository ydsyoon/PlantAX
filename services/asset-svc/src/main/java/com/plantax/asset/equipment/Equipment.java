package com.plantax.asset.equipment;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "EQUIPMENT")
public class Equipment {

    @Id
    private String id;

    private String name;

    @Column(name = "ISO14224_CLASS")
    private String iso14224Class;

    private String className;

    private String unitId;

    private String criticality;

    @Enumerated(EnumType.STRING)
    private EquipmentStatus status;

    private String manufacturer;

    private String model;

    private String location;

    private String standbyFor;

    private Instant commissionedAt;

    private Double healthScore;

    @Enumerated(EnumType.STRING)
    private Severity healthSeverity;

    private Double healthRulHours;

    private Instant healthUpdatedAt;

    protected Equipment() {
    }

    public Equipment(String id, String name, String iso14224Class, String className, String unitId, String criticality,
            EquipmentStatus status, Instant commissionedAt) {
        this.id = id;
        this.name = name;
        this.iso14224Class = iso14224Class;
        this.className = className;
        this.unitId = unitId;
        this.criticality = criticality;
        this.status = status;
        this.commissionedAt = commissionedAt;
        this.healthSeverity = Severity.NORMAL;
    }

    public void updateHealth(double score, Severity severity, Double rulHours, Instant at) {
        this.healthScore = score;
        this.healthSeverity = severity;
        this.healthRulHours = rulHours;
        this.healthUpdatedAt = at;
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public String getIso14224Class() {
        return iso14224Class;
    }

    public String getClassName() {
        return className;
    }

    public String getUnitId() {
        return unitId;
    }

    public String getCriticality() {
        return criticality;
    }

    public EquipmentStatus getStatus() {
        return status;
    }

    public String getManufacturer() {
        return manufacturer;
    }

    public String getModel() {
        return model;
    }

    public String getLocation() {
        return location;
    }

    public String getStandbyFor() {
        return standbyFor;
    }

    public Instant getCommissionedAt() {
        return commissionedAt;
    }

    public Double getHealthScore() {
        return healthScore;
    }

    public Severity getHealthSeverity() {
        return healthSeverity;
    }

    public Double getHealthRulHours() {
        return healthRulHours;
    }

    public Instant getHealthUpdatedAt() {
        return healthUpdatedAt;
    }
}
