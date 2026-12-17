package com.plantax.she.gas;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GasAlarmPolicyTest {

    @ParameterizedTest
    @CsvSource({
            "H2S, 9.9, NORMAL",
            "H2S, 10.0, FIRST",
            "H2S, 14.9, FIRST",
            "H2S, 15.0, SECOND",
            "LEL, 9.9, NORMAL",
            "LEL, 10.0, FIRST",
            "LEL, 25.0, SECOND",
            "O2, 20.9, NORMAL",
            "O2, 19.5, NORMAL",
            "O2, 19.4, FIRST",
            "O2, 23.6, FIRST",
            "O2, 17.9, SECOND"
    })
    void levels(Gas gas, double value, GasLevel expected) {
        assertThat(GasAlarmPolicy.assess(gas, value).level()).isEqualTo(expected);
    }

    @Test
    void raiseEscalateAndClearOnlyOnStateChanges() {
        assertThat(GasAlarmPolicy.next(null, null, Gas.H2S, 5.0)).isEmpty();

        GasAlarmPolicy.Transition raised = GasAlarmPolicy.next(null, null, Gas.H2S, 12.5).orElseThrow();
        assertThat(raised.state()).isEqualTo(AlarmState.RAISED);
        assertThat(raised.level()).isEqualTo(GasLevel.FIRST);
        assertThat(raised.threshold()).isEqualTo(10.0);

        assertThat(GasAlarmPolicy.next(GasLevel.FIRST, 10.0, Gas.H2S, 13.0)).isEmpty();

        GasAlarmPolicy.Transition escalated = GasAlarmPolicy.next(GasLevel.FIRST, 10.0, Gas.H2S, 16.0).orElseThrow();
        assertThat(escalated.state()).isEqualTo(AlarmState.ESCALATED);
        assertThat(escalated.level()).isEqualTo(GasLevel.SECOND);
        assertThat(escalated.threshold()).isEqualTo(15.0);

        assertThat(GasAlarmPolicy.next(GasLevel.SECOND, 15.0, Gas.H2S, 12.0)).isEmpty();
        assertThat(GasAlarmPolicy.next(GasLevel.SECOND, 15.0, Gas.H2S, 9.5)).isEmpty();

        GasAlarmPolicy.Transition cleared = GasAlarmPolicy.next(GasLevel.SECOND, 15.0, Gas.H2S, 8.0).orElseThrow();
        assertThat(cleared.state()).isEqualTo(AlarmState.CLEARED);
        assertThat(cleared.level()).isEqualTo(GasLevel.SECOND);
    }

    @Test
    void directSecondLevelIsRaisedAsSecond() {
        GasAlarmPolicy.Transition raised = GasAlarmPolicy.next(null, null, Gas.LEL, 30.0).orElseThrow();

        assertThat(raised.state()).isEqualTo(AlarmState.RAISED);
        assertThat(raised.level()).isEqualTo(GasLevel.SECOND);
        assertThat(raised.threshold()).isEqualTo(25.0);
    }

    @Test
    void oxygenDeficiencyEscalatesAndClearsWithMargin() {
        assertThat(GasAlarmPolicy.next(null, null, Gas.O2, 19.0).orElseThrow().threshold()).isEqualTo(19.5);
        assertThat(GasAlarmPolicy.next(GasLevel.FIRST, 19.5, Gas.O2, 17.5).orElseThrow().state()).isEqualTo(AlarmState.ESCALATED);
        assertThat(GasAlarmPolicy.next(GasLevel.SECOND, 18.0, Gas.O2, 19.6)).isEmpty();
        assertThat(GasAlarmPolicy.next(GasLevel.SECOND, 18.0, Gas.O2, 20.8).orElseThrow().state()).isEqualTo(AlarmState.CLEARED);
        assertThat(GasAlarmPolicy.next(null, null, Gas.O2, 24.0).orElseThrow().threshold()).isEqualTo(23.5);
    }
}
