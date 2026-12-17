package com.plantax.production.api;

import com.plantax.production.plan.PlanService;
import com.plantax.production.plan.PlanView;
import com.plantax.production.softsensor.SoftsensorService;
import com.plantax.production.store.DailyResult;
import com.plantax.production.store.HourlyResult;
import com.plantax.production.store.ProductionResultService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/production")
@Tag(name = "production")
@Validated
public class ProductionController {

    private final ProductionResultService resultService;
    private final SoftsensorService softsensorService;
    private final PlanService planService;

    public ProductionController(ProductionResultService resultService, SoftsensorService softsensorService, PlanService planService) {
        this.resultService = resultService;
        this.softsensorService = softsensorService;
        this.planService = planService;
    }

    @GetMapping("/kpi/today")
    @Operation(summary = "Today's production KPI (plant-local date)")
    public ProductionViews.Kpi kpiToday() {
        DailyResult today = resultService.todayResult();
        return ProductionViews.Kpi.of(today.date().toString(), today.figures(), resultService.massBalanceThresholdPct());
    }

    @GetMapping("/mass-balance")
    @Operation(summary = "Hourly mass balance; alarm when |imbalance| exceeds the threshold")
    public List<ProductionViews.MassBalanceHour> massBalance(@RequestParam(defaultValue = "24") @Min(1) @Max(720) int hours) {
        double threshold = resultService.massBalanceThresholdPct();
        return resultService.lastHours(hours).stream()
                .map(h -> toMassBalanceHour(h, threshold))
                .toList();
    }

    @GetMapping("/results")
    @Operation(summary = "Daily production results")
    public List<ProductionViews.DailyResultView> results(@RequestParam(defaultValue = "7") @Min(1) @Max(366) int days) {
        List<DailyResult> daily = resultService.lastDays(days);
        if (daily.isEmpty()) {
            return List.of();
        }
        Map<LocalDate, PlanView> plans = planService.list(daily.getFirst().date(), daily.getLast().date()).stream()
                .collect(Collectors.toMap(PlanView::planDate, Function.identity()));
        double threshold = resultService.massBalanceThresholdPct();
        return daily.stream().map(d -> new ProductionViews.DailyResultView(
                d.date().toString(),
                ProductionViews.round(d.figures().crudeT(), 2),
                ProductionViews.products(d.figures()),
                ProductionViews.yields(d.figures()),
                ProductionViews.MassBalance.of(d.figures(), threshold),
                ProductionViews.Energy.of(d.figures()),
                d.hours(),
                d.source().name(),
                ProductionViews.PlanProgress.of(plans.get(d.date()), d.figures()))).toList();
    }

    @GetMapping("/softsensor")
    @Operation(summary = "Soft-sensor predictions with matched lab values")
    public List<SoftsensorService.SeriesPoint> softsensor(@RequestParam(defaultValue = "6") @Min(1) @Max(168) int hours) {
        return softsensorService.series(hours);
    }

    @GetMapping("/softsensor/latest")
    @Operation(summary = "Latest prediction, latest lab value, error and rolling MAPE")
    public SoftsensorService.LatestView softsensorLatest() {
        return softsensorService.latest();
    }

    @GetMapping("/lab-results")
    @Operation(summary = "Lab results, newest first")
    public List<SoftsensorService.LabView> labResults(@RequestParam(defaultValue = "20") @Min(1) @Max(500) int limit) {
        return softsensorService.labResults(limit);
    }

    private static ProductionViews.MassBalanceHour toMassBalanceHour(HourlyResult hour, double threshold) {
        return new ProductionViews.MassBalanceHour(hour.hour().toString(),
                ProductionViews.round(hour.figures().crudeT(), 2),
                ProductionViews.round(hour.figures().outT(), 2),
                ProductionViews.round(hour.figures().imbalancePct(), 3),
                hour.figures().massBalanceAlarm(threshold));
    }
}
