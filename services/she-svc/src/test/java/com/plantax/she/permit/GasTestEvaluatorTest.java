package com.plantax.she.permit;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GasTestEvaluatorTest {

    @Test
    void cleanAtmospherePasses() {
        GasTestEvaluator.Result result = GasTestEvaluator.evaluate(WorkType.COLD, 0.5, 2.0, 20.9);

        assertThat(result.passed()).isTrue();
        assertThat(result.violations()).isEmpty();
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
            "COLD | 15.0 | 0.0 | 20.9 | H2S 15.0ppm ≥ 10ppm",
            "COLD | 10.0 | 0.0 | 20.9 | H2S 10.0ppm ≥ 10ppm",
            "COLD | 0.0 | 12.0 | 20.9 | LEL 12.0% ≥ 10%",
            "HOT | 0.0 | 1.0 | 20.9 | LEL 1.0% ≥ 1%",
            "CONFINED | 0.0 | 0.0 | 18.9 | O2 18.9% < 19.5%",
            "ELECTRICAL | 0.0 | 0.0 | 24.0 | O2 24.0% > 23.5%"
    })
    void violationsAreDescribed(WorkType type, double h2s, double lel, double o2, String expected) {
        GasTestEvaluator.Result result = GasTestEvaluator.evaluate(type, h2s, lel, o2);

        assertThat(result.passed()).isFalse();
        assertThat(result.violations()).containsExactly(expected);
    }

    @Test
    void hotWorkUsesStricterLelLimit() {
        assertThat(GasTestEvaluator.evaluate(WorkType.COLD, 0, 5.0, 20.9).passed()).isTrue();
        assertThat(GasTestEvaluator.evaluate(WorkType.HOT, 0, 5.0, 20.9).passed()).isFalse();
        assertThat(GasTestEvaluator.evaluate(WorkType.HOT, 0, 0.9, 20.9).passed()).isTrue();
    }

    @Test
    void oxygenBoundariesAreInclusive() {
        assertThat(GasTestEvaluator.evaluate(WorkType.COLD, 0, 0, 19.5).passed()).isTrue();
        assertThat(GasTestEvaluator.evaluate(WorkType.COLD, 0, 0, 23.5).passed()).isTrue();
    }

    @Test
    void multipleViolationsAreAllReported() {
        assertThat(GasTestEvaluator.evaluate(WorkType.HOT, 12.3, 3.0, 19.0).violations())
                .containsExactly("H2S 12.3ppm ≥ 10ppm", "LEL 3.0% ≥ 1%", "O2 19.0% < 19.5%");
    }
}
