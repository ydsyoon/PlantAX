package com.plantax.she.gas;

import java.util.Optional;

public final class GasAlarmPolicy {

    public static final double H2S_FIRST = 10.0;
    public static final double H2S_SECOND = 15.0;
    public static final double LEL_FIRST = 10.0;
    public static final double LEL_SECOND = 25.0;
    public static final double O2_LOW_FIRST = 19.5;
    public static final double O2_HIGH_FIRST = 23.5;
    public static final double O2_LOW_SECOND = 18.0;
    public static final double CLEAR_DEADBAND_RATIO = 0.9;
    public static final double O2_CLEAR_MARGIN = 0.2;

    public record Assessment(GasLevel level, Double threshold) {
    }

    public record Transition(AlarmState state, GasLevel level, double threshold) {
    }

    private GasAlarmPolicy() {
    }

    public static Assessment assess(Gas gas, double value) {
        return switch (gas) {
            case H2S -> value >= H2S_SECOND ? new Assessment(GasLevel.SECOND, H2S_SECOND)
                    : value >= H2S_FIRST ? new Assessment(GasLevel.FIRST, H2S_FIRST) : new Assessment(GasLevel.NORMAL, null);
            case LEL -> value >= LEL_SECOND ? new Assessment(GasLevel.SECOND, LEL_SECOND)
                    : value >= LEL_FIRST ? new Assessment(GasLevel.FIRST, LEL_FIRST) : new Assessment(GasLevel.NORMAL, null);
            case O2 -> value < O2_LOW_SECOND ? new Assessment(GasLevel.SECOND, O2_LOW_SECOND)
                    : value < O2_LOW_FIRST ? new Assessment(GasLevel.FIRST, O2_LOW_FIRST)
                    : value > O2_HIGH_FIRST ? new Assessment(GasLevel.FIRST, O2_HIGH_FIRST) : new Assessment(GasLevel.NORMAL, null);
        };
    }

    public static boolean clears(Gas gas, double value) {
        return switch (gas) {
            case H2S -> value < H2S_FIRST * CLEAR_DEADBAND_RATIO;
            case LEL -> value < LEL_FIRST * CLEAR_DEADBAND_RATIO;
            case O2 -> value >= O2_LOW_FIRST + O2_CLEAR_MARGIN && value <= O2_HIGH_FIRST - O2_CLEAR_MARGIN;
        };
    }

    public static Optional<Transition> next(GasLevel activeLevel, Double activeThreshold, Gas gas, double value) {
        Assessment assessment = assess(gas, value);
        if (activeLevel == null || activeLevel == GasLevel.NORMAL) {
            return assessment.level() == GasLevel.NORMAL
                    ? Optional.empty()
                    : Optional.of(new Transition(AlarmState.RAISED, assessment.level(), assessment.threshold()));
        }
        if (activeLevel == GasLevel.FIRST && assessment.level() == GasLevel.SECOND) {
            return Optional.of(new Transition(AlarmState.ESCALATED, GasLevel.SECOND, assessment.threshold()));
        }
        if (clears(gas, value)) {
            return Optional.of(new Transition(AlarmState.CLEARED, activeLevel, activeThreshold));
        }
        return Optional.empty();
    }
}
