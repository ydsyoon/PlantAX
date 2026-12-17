package com.plantax.asset.reliability;

import com.plantax.asset.support.PlantClock;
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

@RestController
@RequestMapping("/api/asset")
@Tag(name = "Reliability", description = "MTBF·MTTR·가용도, 고장모드 파레토, 예방정비 계획")
public class ReliabilityController {

    private final ReliabilityService service;
    private final Clock clock;

    public ReliabilityController(ReliabilityService service, Clock clock) {
        this.service = service;
        this.clock = clock;
    }

    @GetMapping("/reliability")
    @Operation(summary = "설비별 MTBF·MTTR·가용도 (고장 CM 작업오더 기준)")
    public List<ReliabilityCalculator.Result> reliability() {
        return service.reliability();
    }

    @GetMapping("/failure-modes/pareto")
    @Operation(summary = "ISO 14224 고장모드 파레토")
    public List<ReliabilityCalculator.ParetoEntry> pareto() {
        return service.pareto();
    }

    @GetMapping("/pm-plans")
    @Operation(summary = "예방정비 계획")
    public List<ReliabilityService.PmPlanView> pmPlans() {
        return service.pmPlans();
    }

    @GetMapping("/stats/daily")
    @Operation(summary = "일일 작업오더 집계 (batch-svc dailyKpiJob 용)")
    public ReliabilityService.DailyStats daily(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        return service.dailyStats(date != null ? date : LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE)).minusDays(1));
    }
}
