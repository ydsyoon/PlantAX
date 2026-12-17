package com.plantax.batch.kpi;

import com.plantax.batch.support.PlantClock;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;

@RestController
@RequestMapping("/api/batch")
@Tag(name = "KPI", description = "일일 KPI와 일일 생산보고")
public class KpiController {

    private final DailyReportService service;
    private final Clock clock;

    public KpiController(DailyReportService service, Clock clock) {
        this.service = service;
        this.clock = clock;
    }

    @GetMapping("/kpi")
    @Operation(summary = "일일 KPI (최근 days일, 날짜 오름차순)")
    public List<KpiView> kpi(@RequestParam(defaultValue = "30") int days) {
        LocalDate today = LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE));
        int window = Math.max(1, Math.min(days, 3660));
        return service.kpis(today.minusDays(window), today);
    }

    @GetMapping("/reports/daily")
    @Operation(summary = "일일 생산보고 JSON (date 기본값: 어제)")
    public JsonNode daily(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.report(date != null ? date : LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE)).minusDays(1));
    }
}
