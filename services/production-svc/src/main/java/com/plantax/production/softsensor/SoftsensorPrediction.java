package com.plantax.production.softsensor;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Lob;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "SOFTSENSOR_PRED")
public class SoftsensorPrediction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "TS", nullable = false)
    private Instant ts;

    @Column(name = "SIM_CLOCK_H")
    private Double simClockH;

    @Column(name = "UNIT", nullable = false)
    private String unit;

    @Column(name = "TARGET", nullable = false)
    private String target;

    @Column(name = "PRED_VALUE", nullable = false)
    private double value;

    @Column(name = "CI_LO")
    private Double ciLo;

    @Column(name = "CI_HI")
    private Double ciHi;

    @Column(name = "MODEL_VERSION")
    private String modelVersion;

    @Lob
    @Column(name = "SHAP_JSON")
    private String shapJson;

    @Column(name = "RECEIVED_AT", nullable = false)
    private Instant receivedAt;

    protected SoftsensorPrediction() {
    }

    public SoftsensorPrediction(Instant ts, Double simClockH, String unit, String target, double value, Double ciLo, Double ciHi,
                                String modelVersion, String shapJson, Instant receivedAt) {
        this.ts = ts;
        this.simClockH = simClockH;
        this.unit = unit;
        this.target = target;
        this.value = value;
        this.ciLo = ciLo;
        this.ciHi = ciHi;
        this.modelVersion = modelVersion;
        this.shapJson = shapJson;
        this.receivedAt = receivedAt;
    }

    public Long getId() {
        return id;
    }

    public Instant getTs() {
        return ts;
    }

    public Double getSimClockH() {
        return simClockH;
    }

    public String getUnit() {
        return unit;
    }

    public String getTarget() {
        return target;
    }

    public double getValue() {
        return value;
    }

    public Double getCiLo() {
        return ciLo;
    }

    public Double getCiHi() {
        return ciHi;
    }

    public String getModelVersion() {
        return modelVersion;
    }

    public String getShapJson() {
        return shapJson;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }
}
