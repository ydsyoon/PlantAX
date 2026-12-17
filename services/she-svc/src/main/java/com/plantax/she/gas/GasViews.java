package com.plantax.she.gas;

import java.time.Instant;

public final class GasViews {

    private GasViews() {
    }

    public record Readings(Double H2S, Double LEL, Double O2) {
    }

    public record DetectorView(String id, String location, double x, double z, Readings readings, GasLevel level, Instant updatedAt) {

        static DetectorView of(GasDetector detector) {
            return new DetectorView(detector.getId(), detector.getLocation(), detector.getX(), detector.getZ(),
                    new Readings(detector.getH2sPpm(), detector.getLelPct(), detector.getO2Pct()), detector.getLevel(),
                    detector.getUpdatedAt());
        }
    }

    public record AlarmMessage(String alarmId, long ts, String detectorId, Gas gas, double value, String unit, GasLevel level,
            double threshold, AlarmState state) {

        static AlarmMessage of(GasAlarm alarm) {
            return new AlarmMessage(alarm.getId(), alarm.getUpdatedAt().toEpochMilli(), alarm.getDetectorId(), alarm.getGas(),
                    alarm.getValue(), alarm.getUnit(), alarm.getLevel(), alarm.getThreshold(), alarm.getState());
        }
    }

    public record AlarmView(String alarmId, long ts, String detectorId, Gas gas, double value, String unit, GasLevel level,
            double threshold, AlarmState state, double peakValue, Instant raisedAt, Instant clearedAt, boolean acknowledged,
            String ackedBy, Instant ackedAt) {

        static AlarmView of(GasAlarm alarm) {
            return new AlarmView(alarm.getId(), alarm.getUpdatedAt().toEpochMilli(), alarm.getDetectorId(), alarm.getGas(),
                    alarm.getValue(), alarm.getUnit(), alarm.getLevel(), alarm.getThreshold(), alarm.getState(), alarm.getPeakValue(),
                    alarm.getRaisedAt(), alarm.getClearedAt(), alarm.isAcknowledged(), alarm.getAckedBy(), alarm.getAckedAt());
        }
    }
}
