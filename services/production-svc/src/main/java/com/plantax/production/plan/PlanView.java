package com.plantax.production.plan;

import com.plantax.production.domain.Product;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

public record PlanView(Long id, LocalDate planDate, double crudeFeedT, Map<String, Double> targets, String createdBy, Instant createdAt,
                       String updatedBy, Instant updatedAt) {

    public static PlanView of(ProductionPlan plan) {
        Map<String, Double> ordered = new LinkedHashMap<>();
        for (Product product : Product.values()) {
            Double target = plan.getTargets().get(product.name());
            if (target != null) {
                ordered.put(product.name(), target);
            }
        }
        return new PlanView(plan.getId(), plan.getPlanDate(), plan.getCrudeFeedT(), ordered, plan.getCreatedBy(), plan.getCreatedAt(),
                plan.getUpdatedBy(), plan.getUpdatedAt());
    }
}
