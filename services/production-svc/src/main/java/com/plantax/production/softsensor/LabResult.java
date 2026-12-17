package com.plantax.production.softsensor;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "LAB_RESULT")
public class LabResult {

    @Id
    @Column(name = "SAMPLE_ID")
    private String sampleId;

    @Column(name = "SAMPLE_TS", nullable = false)
    private Instant sampleTs;

    @Column(name = "SIM_CLOCK_H")
    private Double simClockH;

    @Column(name = "T95", nullable = false)
    private double t95;

    @Column(name = "PREDICTED_T95")
    private Double predictedT95;

    @Column(name = "PREDICTION_TS")
    private Instant predictionTs;

    @Column(name = "ERROR_PCT")
    private Double errorPct;

    @Column(name = "CREATED_BY", nullable = false)
    private String createdBy;

    @Column(name = "CREATED_AT", nullable = false)
    private Instant createdAt;

    @Column(name = "UPDATED_AT", nullable = false)
    private Instant updatedAt;

    protected LabResult() {
    }

    public LabResult(String sampleId, Instant sampleTs, Double simClockH, double t95, String createdBy, Instant now) {
        this.sampleId = sampleId;
        this.sampleTs = sampleTs;
        this.simClockH = simClockH;
        this.t95 = t95;
        this.createdBy = createdBy;
        this.createdAt = now;
        this.updatedAt = now;
    }

    public void matchPrediction(SoftsensorPrediction prediction, Instant now) {
        this.predictedT95 = prediction.getValue();
        this.predictionTs = prediction.getTs();
        this.errorPct = t95 == 0 ? null : Math.abs(prediction.getValue() - t95) / Math.abs(t95) * 100d;
        this.updatedAt = now;
    }

    public boolean isMatched() {
        return predictedT95 != null;
    }

    public String getSampleId() {
        return sampleId;
    }

    public Instant getSampleTs() {
        return sampleTs;
    }

    public Double getSimClockH() {
        return simClockH;
    }

    public double getT95() {
        return t95;
    }

    public Double getPredictedT95() {
        return predictedT95;
    }

    public Instant getPredictionTs() {
        return predictionTs;
    }

    public Double getErrorPct() {
        return errorPct;
    }

    public String getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
