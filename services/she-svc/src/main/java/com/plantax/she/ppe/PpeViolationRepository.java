package com.plantax.she.ppe;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PpeViolationRepository extends JpaRepository<PpeViolation, String> {

    record ZoneCount(String zone, long count) {
    }

    List<PpeViolation> findByTsGreaterThanEqualOrderByTsDesc(Instant from);

    long countByTsGreaterThanEqualAndTsLessThan(Instant from, Instant to);

    @Query("select new com.plantax.she.ppe.PpeViolationRepository$ZoneCount(p.zone, count(p)) from PpeViolation p where p.ts >= :from group by p.zone order by count(p) desc")
    List<ZoneCount> countByZoneSince(@Param("from") Instant from);
}
