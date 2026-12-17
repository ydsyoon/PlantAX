package com.plantax.batch.kpi;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DailyReportServiceTest {

    @Test
    void synthesizesBalancedReportFromSeededKpi() {
        KpiDaily kpi = new KpiDaily(LocalDate.parse("2026-12-01"), 10800.0, 15.0, 21.5, 2, 1, 4, 0, 3, 0, null, "SEED", List.of());

        Map<String, Object> report = DailyReportService.synthesize(kpi);

        @SuppressWarnings("unchecked")
        Map<String, Object> production = (Map<String, Object>) report.get("production");
        @SuppressWarnings("unchecked")
        Map<String, Double> yields = (Map<String, Double>) production.get("yieldPct");
        @SuppressWarnings("unchecked")
        Map<String, Double> products = (Map<String, Double>) production.get("products");
        assertThat(yields.values().stream().mapToDouble(Double::doubleValue).sum()).isCloseTo(99.7, org.assertj.core.data.Offset.offset(0.01));
        assertThat(products.get("NAPHTHA")).isEqualTo(1620.0);
        assertThat(report.get("source")).isEqualTo("SEED");
        assertThat(((KpiView) report.get("kpi")).ptwIssued()).isEqualTo(4);
        @SuppressWarnings("unchecked")
        Map<String, Object> energy = (Map<String, Object>) production.get("energy");
        assertThat(energy.get("fuelT")).isEqualTo(232.2);
    }
}
