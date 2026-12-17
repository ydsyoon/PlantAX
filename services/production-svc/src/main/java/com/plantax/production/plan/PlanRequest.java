package com.plantax.production.plan;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.time.LocalDate;
import java.util.Map;

public record PlanRequest(
        @NotNull LocalDate planDate,
        @NotNull @Positive Double crudeFeedT,
        Map<String, Double> targets) {
}
