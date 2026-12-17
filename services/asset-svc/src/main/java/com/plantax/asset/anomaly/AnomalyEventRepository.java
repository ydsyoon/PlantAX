package com.plantax.asset.anomaly;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AnomalyEventRepository extends JpaRepository<AnomalyEvent, Long> {

    boolean existsByEventId(String eventId);

    List<AnomalyEvent> findByEquipmentIdAndTsGreaterThanEqualOrderByTsAsc(String equipmentId, Instant from);
}
