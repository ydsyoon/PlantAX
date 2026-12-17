package com.plantax.she.gas;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;

@Entity
@Table(name = "GAS_DETECTOR")
public class GasDetector {

    @Id
    private String id;

    private String location;

    @Column(name = "POS_X")
    private double x;

    @Column(name = "POS_Z")
    private double z;

    @Column(name = "H2S_PPM")
    private Double h2sPpm;

    private Double lelPct;

    @Column(name = "O2_PCT")
    private Double o2Pct;

    @Enumerated(EnumType.STRING)
    @Column(name = "ALARM_LEVEL")
    private GasLevel level;

    private Instant updatedAt;

    protected GasDetector() {
    }

    public GasDetector(String id, String location, double x, double z) {
        this.id = id;
        this.location = location;
        this.x = x;
        this.z = z;
        this.level = GasLevel.NORMAL;
    }

    public void record(Gas gas, double value, Instant at) {
        switch (gas) {
            case H2S -> h2sPpm = value;
            case LEL -> lelPct = value;
            case O2 -> o2Pct = value;
        }
        if (updatedAt == null || at.isAfter(updatedAt)) {
            updatedAt = at;
        }
    }

    public void changeLevel(GasLevel level) {
        this.level = level;
    }

    public String getId() {
        return id;
    }

    public String getLocation() {
        return location;
    }

    public double getX() {
        return x;
    }

    public double getZ() {
        return z;
    }

    public Double getH2sPpm() {
        return h2sPpm;
    }

    public Double getLelPct() {
        return lelPct;
    }

    public Double getO2Pct() {
        return o2Pct;
    }

    public GasLevel getLevel() {
        return level;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }
}
