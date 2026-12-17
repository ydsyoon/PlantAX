package com.plantax.asset.reliability;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;

class ReliabilityCalculatorTest {

    private static final Instant FROM = Instant.parse("2026-01-01T00:00:00Z");
    private static final Instant TO = Instant.parse("2026-01-11T00:00:00Z");

    @Test
    void computesMtbfMttrAndAvailability() {
        List<ReliabilityCalculator.Failure> failures = List.of(
                new ReliabilityCalculator.Failure("P-101", "VIB", Instant.parse("2026-01-03T00:00:00Z"), Instant.parse("2026-01-03T10:00:00Z")),
                new ReliabilityCalculator.Failure("P-101", "ELP", Instant.parse("2026-01-07T00:00:00Z"), Instant.parse("2026-01-07T14:00:00Z")));

        ReliabilityCalculator.Result result = ReliabilityCalculator.compute("P-101", FROM, TO, failures);

        assertThat(result.failures()).isEqualTo(2);
        assertThat(result.observedH()).isEqualTo(240.0);
        assertThat(result.mttrH()).isEqualTo(12.0);
        assertThat(result.mtbfH()).isEqualTo(108.0);
        assertThat(result.availabilityPct()).isEqualTo(90.0);
    }

    @Test
    void noFailuresMeansFullAvailabilityAndUndefinedMtbf() {
        ReliabilityCalculator.Result result = ReliabilityCalculator.compute("C-101", FROM, TO, List.of());

        assertThat(result.mtbfH()).isNull();
        assertThat(result.mttrH()).isNull();
        assertThat(result.availabilityPct()).isEqualTo(100.0);
    }

    @Test
    void failuresOutsideWindowAreIgnored() {
        List<ReliabilityCalculator.Failure> failures = List.of(
                new ReliabilityCalculator.Failure("P-101", "VIB", Instant.parse("2025-12-01T00:00:00Z"), Instant.parse("2025-12-01T10:00:00Z")));

        assertThat(ReliabilityCalculator.compute("P-101", FROM, TO, failures).failures()).isZero();
    }

    @Test
    void paretoSortsByCountWithCumulativePercentage() {
        List<ReliabilityCalculator.ParetoEntry> pareto = ReliabilityCalculator.pareto(List.of("VIB", "ELP", "VIB", "OHE", "VIB", "ELP"));

        assertThat(pareto).extracting(ReliabilityCalculator.ParetoEntry::mode).containsExactly("VIB", "ELP", "OHE");
        assertThat(pareto).extracting(ReliabilityCalculator.ParetoEntry::count).containsExactly(3L, 2L, 1L);
        assertThat(pareto.getFirst().cumulativePct()).isEqualTo(50.0);
        assertThat(pareto.getLast().cumulativePct()).isEqualTo(100.0);
        assertThat(pareto.getFirst().description()).isEqualTo("진동");
    }
}
