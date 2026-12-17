package com.plantax.she.stats;

import com.plantax.she.gas.GasAlarmRepository;
import com.plantax.she.incident.IncidentRepository;
import com.plantax.she.permit.PermitService;
import com.plantax.she.ppe.PpeViolationRepository;
import com.plantax.she.support.PlantClock;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/she/stats")
@Tag(name = "SHE statistics", description = "일일 SHE 집계 (batch-svc dailyKpiJob 용)")
public class SheStatsController {

    public record DailyStats(LocalDate date, long ptwRequested, long ptwIssued, long ptwClosed, long gasAlarms, long ppeViolations,
            long incidents) {
    }

    private final PermitService permits;
    private final GasAlarmRepository alarms;
    private final PpeViolationRepository ppe;
    private final IncidentRepository incidents;
    private final Clock clock;

    public SheStatsController(PermitService permits, GasAlarmRepository alarms, PpeViolationRepository ppe,
            IncidentRepository incidents, Clock clock) {
        this.permits = permits;
        this.alarms = alarms;
        this.ppe = ppe;
        this.incidents = incidents;
        this.clock = clock;
    }

    @GetMapping("/daily")
    @Transactional(readOnly = true)
    @Operation(summary = "일일 PTW 발급·가스경보·PPE 위반·사고 건수 (date 기본값: 어제, Asia/Seoul)")
    public DailyStats daily(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
        LocalDate day = date != null ? date : LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE)).minusDays(1);
        Instant from = day.atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        Instant to = day.plusDays(1).atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        PermitService.PermitDailyStats permitStats = permits.dailyStats(day);
        return new DailyStats(day, permitStats.ptwRequested(), permitStats.ptwIssued(), permitStats.ptwClosed(),
                alarms.countByRaisedAtGreaterThanEqualAndRaisedAtLessThan(from, to),
                ppe.countByTsGreaterThanEqualAndTsLessThan(from, to),
                incidents.countByOccurredAtGreaterThanEqualAndOccurredAtLessThan(from, to));
    }
}
