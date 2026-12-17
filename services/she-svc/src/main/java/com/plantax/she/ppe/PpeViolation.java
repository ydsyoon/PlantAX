package com.plantax.she.ppe;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "PPE_VIOLATION")
public class PpeViolation {

    @Id
    private String eventId;

    private Instant ts;

    private String cameraId;

    private String zone;

    private String violation;

    private Double confidence;

    private String bbox;

    private String snapshotUrl;

    private String modelVersion;

    protected PpeViolation() {
    }

    public PpeViolation(String eventId, Instant ts, String cameraId, String zone, String violation, Double confidence, String bbox,
            String snapshotUrl, String modelVersion) {
        this.eventId = eventId;
        this.ts = ts;
        this.cameraId = cameraId;
        this.zone = zone;
        this.violation = violation;
        this.confidence = confidence;
        this.bbox = bbox;
        this.snapshotUrl = snapshotUrl;
        this.modelVersion = modelVersion;
    }

    public String getEventId() {
        return eventId;
    }

    public Instant getTs() {
        return ts;
    }

    public String getCameraId() {
        return cameraId;
    }

    public String getZone() {
        return zone;
    }

    public String getViolation() {
        return violation;
    }

    public Double getConfidence() {
        return confidence;
    }

    public String getBbox() {
        return bbox;
    }

    public String getSnapshotUrl() {
        return snapshotUrl;
    }

    public String getModelVersion() {
        return modelVersion;
    }
}
