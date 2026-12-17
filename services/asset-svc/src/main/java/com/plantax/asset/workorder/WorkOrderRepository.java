package com.plantax.asset.workorder;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkOrderRepository extends JpaRepository<WorkOrder, Long> {

    Optional<WorkOrder> findByWoNo(String woNo);

    List<WorkOrder> findAllByOrderByCreatedAtDesc();

    List<WorkOrder> findByStatusInOrderByCreatedAtDesc(Collection<WorkOrderStatus> statuses);

    List<WorkOrder> findByEquipmentIdAndStatusInOrderByCreatedAtDesc(String equipmentId, Collection<WorkOrderStatus> statuses);

    boolean existsByEquipmentIdAndTypeAndStatusIn(String equipmentId, WorkOrderType type, Collection<WorkOrderStatus> statuses);

    List<WorkOrder> findByTypeAndFailureModeIsNotNullAndCompletedAtIsNotNull(WorkOrderType type);

    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(Instant from, Instant to);

    long countByCompletedAtGreaterThanEqualAndCompletedAtLessThan(Instant from, Instant to);

    long countByTypeAndCreatedAtGreaterThanEqualAndCreatedAtLessThan(WorkOrderType type, Instant from, Instant to);

    long countByStatusIn(Collection<WorkOrderStatus> statuses);
}
