package com.plantax.production.plan;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.production.domain.Product;
import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlanService {

    private final ProductionPlanRepository repository;
    private final Clock clock;

    public PlanService(ProductionPlanRepository repository, Clock clock) {
        this.repository = repository;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<PlanView> list(LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw ApiException.badRequest("INVALID_RANGE", "from must not be after to");
        }
        return repository.findByPlanDateBetweenOrderByPlanDateAsc(from, to).stream().map(PlanView::of).toList();
    }

    @Transactional(readOnly = true)
    public PlanView get(LocalDate planDate) {
        return repository.findByPlanDate(planDate).map(PlanView::of).orElseThrow(() -> ApiException.notFound("Production plan", planDate));
    }

    @Transactional(readOnly = true)
    public Optional<PlanView> find(LocalDate planDate) {
        return repository.findByPlanDate(planDate).map(PlanView::of);
    }

    @Transactional
    public PlanView create(PlanRequest request) {
        if (repository.existsByPlanDate(request.planDate())) {
            throw new ApiException(HttpStatus.CONFLICT, "PLAN_EXISTS", "A production plan already exists for " + request.planDate(),
                    Map.of("planDate", request.planDate().toString()));
        }
        ProductionPlan plan = new ProductionPlan(request.planDate(), request.crudeFeedT(), normalizeTargets(request.targets()),
                CurrentUser.get().id(), clock.instant());
        return PlanView.of(repository.save(plan));
    }

    @Transactional
    public PlanView update(LocalDate planDate, PlanRequest request) {
        if (!planDate.equals(request.planDate())) {
            throw ApiException.badRequest("PLAN_DATE_MISMATCH", "planDate in body must match the path");
        }
        ProductionPlan plan = repository.findByPlanDate(planDate).orElseThrow(() -> ApiException.notFound("Production plan", planDate));
        plan.update(request.crudeFeedT(), normalizeTargets(request.targets()), CurrentUser.get().id(), clock.instant());
        return PlanView.of(plan);
    }

    @Transactional
    public void delete(LocalDate planDate) {
        ProductionPlan plan = repository.findByPlanDate(planDate).orElseThrow(() -> ApiException.notFound("Production plan", planDate));
        repository.delete(plan);
    }

    static Map<String, Double> normalizeTargets(Map<String, Double> targets) {
        Map<String, Double> normalized = new LinkedHashMap<>();
        if (targets == null) {
            return normalized;
        }
        targets.forEach((key, value) -> {
            Product product = Product.parse(key).orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_PRODUCT",
                    "Unknown product " + key, Map.of("allowed", List.of(Product.values()).toString())));
            if (value == null || value < 0) {
                throw ApiException.badRequest("INVALID_TARGET", "Target for " + key + " must be zero or positive");
            }
            normalized.put(product.name(), value);
        });
        return normalized;
    }
}
