package com.plantax.asset.anomaly;

import com.plantax.asset.equipment.Severity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "ANOMALY_EVENT")
public class AnomalyEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String eventId;

    private String equipmentId;

    private Instant ts;

    @Column(name = "SIM_CLOCK_H")
    private Double simClockH;

    private double score;

    private Double threshold;

    @Enumerated(EnumType.STRING)
    private Severity severity;

    private Double rulHours;

    @Lob
    private String contributions;

    private String modelVersion;

    private String workOrderNo;

    private Instant receivedAt;

    protected AnomalyEvent() {
    }

    public AnomalyEvent(String eventId, String equipmentId, Instant ts, Double simClockH, double score, Double threshold,
            Severity severity, Double rulHours, String contributions, String modelVersion, Instant receivedAt) {
        this.eventId = eventId;
        this.equipmentId = equipmentId;
        this.ts = ts;
        this.simClockH = simClockH;
        this.score = score;
        this.threshold = threshold;
        this.severity = severity;
        this.rulHours = rulHours;
        this.contributions = contributions;
        this.modelVersion = modelVersion;
        this.receivedAt = receivedAt;
    }

    public void linkWorkOrder(String woNo) {
        this.workOrderNo = woNo;
    }

    public Long getId() {
        return id;
    }

    public String getEventId() {
        return eventId;
    }

    public String getEquipmentId() {
        return equipmentId;
    }

    public Instant getTs() {
        return ts;
    }

    public Double getSimClockH() {
        return simClockH;
    }

    public double getScore() {
        return score;
    }

    public Double getThreshold() {
        return threshold;
    }

    public Severity getSeverity() {
        return severity;
    }

    public Double getRulHours() {
        return rulHours;
    }

    public String getContributions() {
        return contributions;
    }

    public String getModelVersion() {
        return modelVersion;
    }

    public String getWorkOrderNo() {
        return workOrderNo;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }
}
