package com.plantax.production.softsensor;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface SoftsensorPredictionRepository extends JpaRepository<SoftsensorPrediction, Long> {

    Optional<SoftsensorPrediction> findFirstByTsLessThanEqualOrderByTsDesc(Instant ts);

    Optional<SoftsensorPrediction> findFirstByTsGreaterThanEqualOrderByTsAsc(Instant ts);

    Optional<SoftsensorPrediction> findFirstByOrderByTsDesc();

    List<SoftsensorPrediction> findByTsGreaterThanEqualOrderByTsAsc(Instant from);

    @Modifying
    @Query("delete from SoftsensorPrediction p where p.ts < :cutoff")
    int deleteOlderThan(@Param("cutoff") Instant cutoff);
}
