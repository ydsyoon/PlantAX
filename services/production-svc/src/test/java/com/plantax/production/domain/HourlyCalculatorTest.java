package com.plantax.production.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class HourlyCalculatorTest {

    private static final Instant HOUR = Instant.parse("2026-12-17T01:00:00Z");

    @Test
    void convertsMinuteAveragesInTonnesPerHourToTonnes() {
        List<TagMinute> minutes = new ArrayList<>();
        for (int m = 0; m < 60; m++) {
            Instant bucket = HOUR.plusSeconds(m * 60L);
            minutes.add(minute(ProductionTags.CRUDE_FEED, bucket, 450));
            minutes.add(minute("C-101.LPG_FLOW", bucket, 11.25));
            minutes.add(minute("C-101.NAPHTHA_FLOW", bucket, 67.5));
            minutes.add(minute("C-101.KERO_FLOW", bucket, 54));
            minutes.add(minute("C-101.DIESEL_FLOW", bucket, 112.5));
            minutes.add(minute("C-101.RESID_FLOW", bucket, 203.4));
            minutes.add(minute(ProductionTags.FUEL, bucket, 9.6));
            minutes.add(minute("P-101.VIB", bucket, 2.0));
        }

        HourlyCalculator.Result result = HourlyCalculator.calculate(minutes);

        ProductionFigures figures = result.figures();
        assertThat(result.minutes()).isEqualTo(60);
        assertThat(figures.crudeT()).isCloseTo(450, within(1e-9));
        assertThat(figures.productT(Product.NAPHTHA)).isCloseTo(67.5, within(1e-9));
        assertThat(figures.fuelT()).isCloseTo(9.6, within(1e-9));
        assertThat(figures.outT()).isCloseTo(448.65, within(1e-9));
        assertThat(figures.imbalancePct()).isCloseTo(0.3, within(1e-9));
        assertThat(figures.massBalanceAlarm(2.0)).isFalse();
        assertThat(figures.yieldPct(Product.DIESEL)).isCloseTo(25.0, within(1e-9));
        assertThat(figures.fuelIntensity()).isCloseTo(21.333, within(1e-3));
    }

    @Test
    void partialHourCountsOnlyReceivedMinutes() {
        HourlyCalculator.Result result = HourlyCalculator.calculate(List.of(
                minute(ProductionTags.CRUDE_FEED, HOUR, 450),
                minute(ProductionTags.CRUDE_FEED, HOUR.plusSeconds(60), 390)));

        assertThat(result.minutes()).isEqualTo(2);
        assertThat(result.figures().crudeT()).isCloseTo(14.0, within(1e-9));
    }

    @Test
    void flagsMassBalanceOutsideThreshold() {
        ProductionFigures biased = new ProductionFigures(450, Map.of(Product.RESIDUE, 470d), 9);

        assertThat(biased.imbalancePct()).isCloseTo(-4.444, within(1e-3));
        assertThat(biased.massBalanceAlarm(2.0)).isTrue();
        assertThat(ProductionFigures.EMPTY.massBalanceAlarm(2.0)).isFalse();
        assertThat(ProductionFigures.EMPTY.imbalancePct()).isZero();
    }

    @Test
    void sumsFigures() {
        ProductionFigures a = new ProductionFigures(10, Map.of(Product.LPG, 1d), 0.5);
        ProductionFigures b = new ProductionFigures(20, Map.of(Product.LPG, 2d, Product.DIESEL, 5d), 1);

        ProductionFigures sum = a.plus(b);

        assertThat(sum.crudeT()).isEqualTo(30);
        assertThat(sum.productT(Product.LPG)).isEqualTo(3);
        assertThat(sum.productT(Product.DIESEL)).isEqualTo(5);
        assertThat(sum.productT(Product.KEROSENE)).isZero();
        assertThat(sum.fuelT()).isEqualTo(1.5);
    }

    private static TagMinute minute(String tag, Instant bucket, double avg) {
        return new TagMinute(tag, bucket, avg, avg, avg, 60);
    }
}
