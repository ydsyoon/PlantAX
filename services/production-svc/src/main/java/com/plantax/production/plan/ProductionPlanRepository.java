package com.plantax.production.plan;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ProductionPlanRepository extends JpaRepository<ProductionPlan, Long> {

    Optional<ProductionPlan> findByPlanDate(LocalDate planDate);

    List<ProductionPlan> findByPlanDateBetweenOrderByPlanDateAsc(LocalDate from, LocalDate to);

    boolean existsByPlanDate(LocalDate planDate);
}
