package com.plantax.asset.workorder;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WorkOrderHistoryRepository extends JpaRepository<WorkOrderHistory, Long> {

    List<WorkOrderHistory> findByWorkOrderIdOrderByChangedAtAscIdAsc(Long workOrderId);
}
