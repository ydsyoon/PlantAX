package com.plantax.asset.reliability;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PmPlanRepository extends JpaRepository<PmPlan, Long> {

    List<PmPlan> findAllByOrderByNextDueAtAsc();
}
