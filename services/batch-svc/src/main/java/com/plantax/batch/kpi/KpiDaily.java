package com.plantax.batch.kpi;

import java.time.LocalDate;
import java.util.List;

public record KpiDaily(
        LocalDate date,
        Double crudeFeedT,
        Double naphthaYieldPct,
        Double fuelIntensity,
        Integer woOpened,
        Integer woClosed,
        Integer ptwIssued,
        Integer gasAlarms,
        Integer ppeViolations,
        Integer incidents,
        String reportJson,
        String source,
        List<String> unavailableSources) {
}
