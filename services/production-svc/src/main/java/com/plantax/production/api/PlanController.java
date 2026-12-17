package com.plantax.production.api;

import com.plantax.production.plan.PlanRequest;
import com.plantax.production.plan.PlanService;
import com.plantax.production.plan.PlanView;
import com.plantax.production.store.ProductionResultService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/production/plans")
@Tag(name = "production-plans")
public class PlanController {

    private final PlanService planService;
    private final ProductionResultService resultService;

    public PlanController(PlanService planService, ProductionResultService resultService) {
        this.planService = planService;
        this.resultService = resultService;
    }

    @GetMapping
    @Operation(summary = "Production plans in a date range (default: 7 days back to 30 days ahead)")
    public List<PlanView> list(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                               @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        LocalDate today = resultService.today();
        return planService.list(from == null ? today.minusDays(7) : from, to == null ? today.plusDays(30) : to);
    }

    @GetMapping("/{planDate}")
    @Operation(summary = "Production plan for one date")
    public PlanView get(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate planDate) {
        return planService.get(planDate);
    }

    @PostMapping
    @Operation(summary = "Create a production plan")
    public ResponseEntity<PlanView> create(@Valid @RequestBody PlanRequest request) {
        PlanView created = planService.create(request);
        return ResponseEntity.created(URI.create("/api/production/plans/" + created.planDate())).body(created);
    }

    @PutMapping("/{planDate}")
    @Operation(summary = "Replace a production plan")
    public PlanView update(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate planDate,
                           @Valid @RequestBody PlanRequest request) {
        return planService.update(planDate, request);
    }

    @DeleteMapping("/{planDate}")
    @Operation(summary = "Delete a production plan")
    public ResponseEntity<Void> delete(@PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate planDate) {
        planService.delete(planDate);
        return ResponseEntity.noContent().build();
    }
}
