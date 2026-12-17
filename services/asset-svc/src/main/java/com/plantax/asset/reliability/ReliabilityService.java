package com.plantax.asset.reliability;

import com.plantax.asset.equipment.EquipmentRepository;
import com.plantax.asset.support.PlantClock;
import com.plantax.asset.workorder.WorkOrder;
import com.plantax.asset.workorder.WorkOrderRepository;
import com.plantax.asset.workorder.WorkOrderStatus;
import com.plantax.asset.workorder.WorkOrderType;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ReliabilityService {

    public record PmPlanView(Long id, String equipmentId, String maintainableItem, String task, String strategy,
            int intervalDays, Instant lastDoneAt, Instant nextDueAt, boolean overdue, long daysUntilDue) {
    }

    public record DailyStats(LocalDate date, long woOpened, long woClosed, long pdmCreated, long openWorkOrders) {
    }

    private final EquipmentRepository equipment;
    private final WorkOrderRepository orders;
    private final PmPlanRepository plans;
    private final Clock clock;

    public ReliabilityService(EquipmentRepository equipment, WorkOrderRepository orders, PmPlanRepository plans, Clock clock) {
        this.equipment = equipment;
        this.orders = orders;
        this.plans = plans;
        this.clock = clock;
    }

    public List<ReliabilityCalculator.Result> reliability() {
        Instant now = clock.instant();
        Map<String, List<ReliabilityCalculator.Failure>> failures = failures().stream()
                .collect(Collectors.groupingBy(ReliabilityCalculator.Failure::equipmentId));
        return equipment.findAllByOrderByIdAsc().stream()
                .map(item -> ReliabilityCalculator.compute(item.getId(), item.getCommissionedAt(), now,
                        failures.getOrDefault(item.getId(), List.of())))
                .toList();
    }

    public List<ReliabilityCalculator.ParetoEntry> pareto() {
        return ReliabilityCalculator.pareto(failures().stream().map(ReliabilityCalculator.Failure::mode).toList());
    }

    public List<PmPlanView> pmPlans() {
        Instant now = clock.instant();
        return plans.findAllByOrderByNextDueAtAsc().stream()
                .map(plan -> new PmPlanView(plan.getId(), plan.getEquipmentId(), plan.getMaintainableItem(), plan.getTask(),
                        plan.getStrategy(), plan.getIntervalDays(), plan.getLastDoneAt(), plan.getNextDueAt(),
                        plan.getNextDueAt().isBefore(now), ChronoUnit.DAYS.between(now, plan.getNextDueAt())))
                .toList();
    }

    public DailyStats dailyStats(LocalDate date) {
        Instant from = date.atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        Instant to = date.plusDays(1).atStartOfDay(PlantClock.PLANT_ZONE).toInstant();
        return new DailyStats(date,
                orders.countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(from, to),
                orders.countByCompletedAtGreaterThanEqualAndCompletedAtLessThan(from, to),
                orders.countByTypeAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(WorkOrderType.PDM, from, to),
                orders.countByStatusIn(WorkOrderStatus.openStatuses()));
    }

    private List<ReliabilityCalculator.Failure> failures() {
        return orders.findByTypeAndFailureModeIsNotNullAndCompletedAtIsNotNull(WorkOrderType.CM).stream()
                .map(ReliabilityService::toFailure)
                .toList();
    }

    private static ReliabilityCalculator.Failure toFailure(WorkOrder order) {
        Instant failedAt = order.getFailedAt() != null ? order.getFailedAt() : order.getCreatedAt();
        return new ReliabilityCalculator.Failure(order.getEquipmentId(), order.getFailureMode(), failedAt, order.getCompletedAt());
    }
}
