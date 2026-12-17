package com.plantax.batch.kpi;

import java.time.LocalDate;
import java.util.List;

public record KpiView(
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
        String source,
        List<String> unavailableSources) {

    public static KpiView of(KpiDaily kpi) {
        return new KpiView(kpi.date(), round(kpi.crudeFeedT(), 2), round(kpi.naphthaYieldPct(), 3), round(kpi.fuelIntensity(), 3),
                kpi.woOpened(), kpi.woClosed(), kpi.ptwIssued(), kpi.gasAlarms(), kpi.ppeViolations(), kpi.incidents(), kpi.source(),
                kpi.unavailableSources());
    }

    private static Double round(Double value, int digits) {
        if (value == null) {
            return null;
        }
        double factor = Math.pow(10, digits);
        return Math.round(value * factor) / factor;
    }
}
