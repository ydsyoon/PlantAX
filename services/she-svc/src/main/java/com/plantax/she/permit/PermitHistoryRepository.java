package com.plantax.she.permit;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PermitHistoryRepository extends JpaRepository<PermitHistory, Long> {

    List<PermitHistory> findByPermitIdOrderByChangedAtAscIdAsc(Long permitId);

    @Query("select count(distinct h.permitId) from PermitHistory h where h.toStatus = :status and h.changedAt >= :from and h.changedAt < :to")
    long countPermitsReaching(@Param("status") String status, @Param("from") Instant from, @Param("to") Instant to);
}
