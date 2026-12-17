package com.plantax.production.softsensor;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LabResultRepository extends JpaRepository<LabResult, String> {

    List<LabResult> findAllByOrderBySampleTsDesc(Limit limit);

    List<LabResult> findByErrorPctIsNotNullOrderBySampleTsDesc(Limit limit);

    List<LabResult> findByPredictedT95IsNullAndSampleTsGreaterThanEqual(Instant from);

    List<LabResult> findBySampleTsGreaterThanEqualOrderBySampleTsAsc(Instant from);

    Optional<LabResult> findFirstByOrderBySampleTsDesc();
}
