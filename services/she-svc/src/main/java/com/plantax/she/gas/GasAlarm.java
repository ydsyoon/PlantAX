package com.plantax.she.gas;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "GAS_ALARM")
public class GasAlarm {

    @Id
    private String id;

    private String detectorId;

    @Enumerated(EnumType.STRING)
    private Gas gas;

    @Column(name = "GAS_VALUE")
    private double value;

    private double peakValue;

    private String unit;

    @Enumerated(EnumType.STRING)
    @Column(name = "ALARM_LEVEL")
    private GasLevel level;

    private double threshold;

    @Enumerated(EnumType.STRING)
    private AlarmState state;

    private Instant raisedAt;

    private Instant updatedAt;

    private Instant clearedAt;

    private boolean acknowledged;

    private String ackedBy;

    private Instant ackedAt;

    protected GasAlarm() {
    }

    public static GasAlarm raise(String detectorId, Gas gas, double value, GasLevel level, double threshold, Instant at) {
        GasAlarm alarm = new GasAlarm();
        alarm.id = UUID.randomUUID().toString();
        alarm.detectorId = detectorId;
        alarm.gas = gas;
        alarm.value = value;
        alarm.peakValue = value;
        alarm.unit = gas.unit();
        alarm.level = level;
        alarm.threshold = threshold;
        alarm.state = AlarmState.RAISED;
        alarm.raisedAt = at;
        alarm.updatedAt = at;
        return alarm;
    }

    public void observe(double latest, Instant at) {
        value = latest;
        boolean worse = gas == Gas.O2 ? Math.abs(latest - 20.9) > Math.abs(peakValue - 20.9) : latest > peakValue;
        if (worse) {
            peakValue = latest;
        }
        updatedAt = at;
    }

    public void escalate(GasLevel newLevel, double newThreshold, Instant at) {
        level = newLevel;
        threshold = newThreshold;
        state = AlarmState.ESCALATED;
        updatedAt = at;
    }

    public void clear(Instant at) {
        state = AlarmState.CLEARED;
        clearedAt = at;
        updatedAt = at;
    }

    public void acknowledge(String by, Instant at) {
        if (!acknowledged) {
            acknowledged = true;
            ackedBy = by;
            ackedAt = at;
        }
    }

    public boolean isActive() {
        return state != AlarmState.CLEARED;
    }

    public String getId() {
        return id;
    }

    public String getDetectorId() {
        return detectorId;
    }

    public Gas getGas() {
        return gas;
    }

    public double getValue() {
        return value;
    }

    public double getPeakValue() {
        return peakValue;
    }

    public String getUnit() {
        return unit;
    }

    public GasLevel getLevel() {
        return level;
    }

    public double getThreshold() {
        return threshold;
    }

    public AlarmState getState() {
        return state;
    }

    public Instant getRaisedAt() {
        return raisedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public Instant getClearedAt() {
        return clearedAt;
    }

    public boolean isAcknowledged() {
        return acknowledged;
    }

    public String getAckedBy() {
        return ackedBy;
    }

    public Instant getAckedAt() {
        return ackedAt;
    }
}
