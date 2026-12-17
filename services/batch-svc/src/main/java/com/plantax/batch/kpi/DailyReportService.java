package com.plantax.batch.kpi;

import com.plantax.common.web.ApiException;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class DailyReportService {

    static final double LPG_SHARE = 2.5;
    static final double KEROSENE_SHARE = 12.0;
    static final double DIESEL_SHARE = 25.0;
    static final double LOSS_SHARE = 0.3;

    private final KpiRepository kpis;
    private final JsonMapper json;

    public DailyReportService(KpiRepository kpis, JsonMapper json) {
        this.kpis = kpis;
        this.json = json;
    }

    public List<KpiView> kpis(LocalDate fromInclusive, LocalDate toInclusive) {
        return kpis.findBetween(fromInclusive, toInclusive).stream().map(KpiView::of).toList();
    }

    public JsonNode report(LocalDate date) {
        KpiDaily kpi = kpis.find(date).orElseThrow(() -> ApiException.notFound("Daily report", date));
        if (kpi.reportJson() != null && !kpi.reportJson().isBlank()) {
            return json.readTree(kpi.reportJson());
        }
        return json.valueToTree(synthesize(kpi));
    }

    static Map<String, Object> synthesize(KpiDaily kpi) {
        Map<String, Object> report = new LinkedHashMap<>();
        report.put("date", kpi.date().toString());
        report.put("unit", "CDU-1");
        report.put("source", kpi.source());
        Map<String, Object> production = new LinkedHashMap<>();
        if (kpi.crudeFeedT() != null) {
            double crude = kpi.crudeFeedT();
            double naphtha = kpi.naphthaYieldPct() == null ? 15.0 : kpi.naphthaYieldPct();
            double residue = 100.0 - LOSS_SHARE - LPG_SHARE - naphtha - KEROSENE_SHARE - DIESEL_SHARE;
            Map<String, Double> yields = new LinkedHashMap<>();
            yields.put("LPG", LPG_SHARE);
            yields.put("NAPHTHA", round(naphtha));
            yields.put("KEROSENE", KEROSENE_SHARE);
            yields.put("DIESEL", DIESEL_SHARE);
            yields.put("RESIDUE", round(residue));
            Map<String, Double> products = new LinkedHashMap<>();
            yields.forEach((product, share) -> products.put(product, round(crude * share / 100.0)));
            double outT = products.values().stream().mapToDouble(Double::doubleValue).sum();
            production.put("crudeFeedT", round(crude));
            production.put("products", products);
            production.put("yieldPct", yields);
            production.put("massBalance", Map.of("inT", round(crude), "outT", round(outT), "lossT", round(crude - outT),
                    "imbalancePct", round((crude - outT) / crude * 100.0 - LOSS_SHARE), "alarm", false));
            if (kpi.fuelIntensity() != null) {
                production.put("energy", Map.of("fuelT", round(kpi.fuelIntensity() * crude / 1000.0), "fuelIntensity", kpi.fuelIntensity()));
            }
        }
        report.put("production", production);
        Map<String, Object> maintenance = new LinkedHashMap<>();
        maintenance.put("woOpened", kpi.woOpened());
        maintenance.put("woClosed", kpi.woClosed());
        report.put("maintenance", maintenance);
        Map<String, Object> safety = new LinkedHashMap<>();
        safety.put("ptwIssued", kpi.ptwIssued());
        safety.put("gasAlarms", kpi.gasAlarms());
        safety.put("ppeViolations", kpi.ppeViolations());
        safety.put("incidents", kpi.incidents());
        report.put("safety", safety);
        report.put("unavailableSources", kpi.unavailableSources());
        report.put("kpi", KpiView.of(kpi));
        return report;
    }

    private static double round(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
}
