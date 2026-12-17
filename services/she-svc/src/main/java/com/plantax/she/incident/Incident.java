package com.plantax.she.incident;

import com.plantax.she.support.JsonStrings;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.List;

@Entity
@Table(name = "INCIDENT")
public class Incident {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String incidentNo;

    @Column(name = "INCIDENT_TYPE")
    private String type;

    private String title;

    private String description;

    private String unitId;

    private String equipmentId;

    @Lob
    private String whys;

    private String status;

    private String reportedBy;

    private Instant occurredAt;

    private Instant createdAt;

    protected Incident() {
    }

    public Incident(String incidentNo, String type, String title, String description, String unitId, String equipmentId,
            List<String> whys, String reportedBy, Instant occurredAt, Instant createdAt) {
        this.incidentNo = incidentNo;
        this.type = type;
        this.title = title;
        this.description = description;
        this.unitId = unitId;
        this.equipmentId = equipmentId;
        this.whys = JsonStrings.write(whys == null ? List.of() : whys);
        this.status = "OPEN";
        this.reportedBy = reportedBy;
        this.occurredAt = occurredAt;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getIncidentNo() {
        return incidentNo;
    }

    public String getType() {
        return type;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public String getUnitId() {
        return unitId;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public List<String> whyList() {
        return JsonStrings.readList(whys);
    }

    public String getStatus() {
        return status;
    }

    public String getReportedBy() {
        return reportedBy;
    }

    public Instant getOccurredAt() {
        return occurredAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
