package com.plantax.batch.kpi;

import com.plantax.batch.support.PlantClock;
import java.time.Clock;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.batch.infrastructure.item.ItemProcessor;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class KpiAggregator implements ItemProcessor<LocalDate, KpiDaily> {

    public static final String PRODUCTION = "production";
    public static final String ASSET = "asset";
    public static final String SHE = "she";

    private static final Logger log = LoggerFactory.getLogger(KpiAggregator.class);

    private final RestClient production;
    private final RestClient asset;
    private final RestClient she;
    private final JsonMapper json;
    private final Clock clock;

    public KpiAggregator(@Qualifier("productionClient") RestClient production, @Qualifier("assetClient") RestClient asset,
            @Qualifier("sheClient") RestClient she, JsonMapper json, Clock clock) {
        this.production = production;
        this.asset = asset;
        this.she = she;
        this.json = json;
        this.clock = clock;
    }

    @Override
    public KpiDaily process(LocalDate date) {
        return aggregate(date);
    }

    public KpiDaily aggregate(LocalDate date) {
        List<String> unavailable = new ArrayList<>();
        Optional<JsonNode> productionDay = productionFor(date);
        Optional<JsonNode> assetDay = fetch(asset, "/api/asset/stats/daily?date=" + date, ASSET);
        Optional<JsonNode> sheDay = fetch(she, "/api/she/stats/daily?date=" + date, SHE);
        if (productionDay.isEmpty()) {
            unavailable.add(PRODUCTION);
        }
        if (assetDay.isEmpty()) {
            unavailable.add(ASSET);
        }
        if (sheDay.isEmpty()) {
            unavailable.add(SHE);
        }
        Double crude = productionDay.map(p -> number(p, "crudeFeedT")).orElse(null);
        Double naphtha = productionDay.map(p -> naphthaYield(p, crude)).orElse(null);
        Double fuelIntensity = productionDay.map(p -> number(p.get("energy"), "fuelIntensity")).orElse(null);

        Map<String, Object> report = new LinkedHashMap<>();
        report.put("date", date.toString());
        report.put("unit", "CDU-1");
        report.put("generatedAt", clock.instant().toString());
        report.put("source", "JOB");
        Map<String, Object> productionSection = new LinkedHashMap<>();
        productionDay.ifPresent(p -> {
            productionSection.put("crudeFeedT", crude);
            productionSection.put("products", p.get("products"));
            productionSection.put("yieldPct", p.get("yieldPct"));
            productionSection.put("massBalance", p.get("massBalance"));
            productionSection.put("energy", p.get("energy"));
        });
        report.put("production", productionSection);
        report.put("maintenance", assetDay.map(node -> section(node, "woOpened", "woClosed", "pdmCreated", "openWorkOrders")).orElse(Map.of()));
        report.put("safety", sheDay.map(node -> section(node, "ptwRequested", "ptwIssued", "ptwClosed", "gasAlarms", "ppeViolations", "incidents"))
                .orElse(Map.of()));
        report.put("unavailableSources", unavailable);

        KpiDaily kpi = new KpiDaily(date, crude, naphtha, fuelIntensity,
                assetDay.map(n -> integer(n, "woOpened")).orElse(null),
                assetDay.map(n -> integer(n, "woClosed")).orElse(null),
                sheDay.map(n -> integer(n, "ptwIssued")).orElse(null),
                sheDay.map(n -> integer(n, "gasAlarms")).orElse(null),
                sheDay.map(n -> integer(n, "ppeViolations")).orElse(null),
                sheDay.map(n -> integer(n, "incidents")).orElse(null),
                json.writeValueAsString(report), "JOB", List.copyOf(unavailable));
        report.put("kpi", KpiView.of(kpi));
        return new KpiDaily(kpi.date(), kpi.crudeFeedT(), kpi.naphthaYieldPct(), kpi.fuelIntensity(), kpi.woOpened(), kpi.woClosed(),
                kpi.ptwIssued(), kpi.gasAlarms(), kpi.ppeViolations(), kpi.incidents(), json.writeValueAsString(report), kpi.source(),
                kpi.unavailableSources());
    }

    private Optional<JsonNode> productionFor(LocalDate date) {
        LocalDate today = LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE));
        long days = Math.max(1, Math.min(366, ChronoUnit.DAYS.between(date, today) + 1));
        Optional<JsonNode> found = fetch(production, "/api/production/results?days=" + days, PRODUCTION)
                .flatMap(results -> results.valueStream().filter(day -> date.toString().equals(text(day, "date"))).findFirst());
        if (found.isEmpty() && date.equals(today)) {
            return fetch(production, "/api/production/kpi/today", PRODUCTION);
        }
        return found;
    }

    private Optional<JsonNode> fetch(RestClient client, String uri, String source) {
        try {
            String body = client.get().uri(uri).retrieve().body(String.class);
            return body == null || body.isBlank() ? Optional.empty() : Optional.of(json.readTree(body));
        } catch (RuntimeException unavailable) {
            log.warn("{} unavailable for {}: {}", source, uri, unavailable.getMessage());
            return Optional.empty();
        }
    }

    private static Double naphthaYield(JsonNode day, Double crude) {
        JsonNode yields = day.get("yieldPct");
        Double direct = yields == null ? null : number(yields, "NAPHTHA");
        if (direct != null) {
            return direct;
        }
        JsonNode products = day.get("products");
        Double naphthaT = products == null ? null : number(products, "NAPHTHA");
        return naphthaT == null || crude == null || crude == 0 ? null : naphthaT / crude * 100.0;
    }

    private static Map<String, Object> section(JsonNode node, String... fields) {
        Map<String, Object> values = new LinkedHashMap<>();
        for (String field : fields) {
            JsonNode value = node.get(field);
            values.put(field, value == null || value.isNull() ? null : value.isNumber() ? value.numberValue() : value.asString());
        }
        return values;
    }

    static Double number(JsonNode node, String field) {
        if (node == null) {
            return null;
        }
        JsonNode value = node.get(field);
        return value != null && value.isNumber() ? value.asDouble() : null;
    }

    static Integer integer(JsonNode node, String field) {
        Double value = number(node, field);
        return value == null ? null : (int) Math.round(value);
    }

    private static String text(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return value == null ? null : value.asString();
    }
}
