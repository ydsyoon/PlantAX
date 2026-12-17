package com.plantax.asset.equipment;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MaintainableItemRepository extends JpaRepository<MaintainableItem, Long> {

    List<MaintainableItem> findByEquipmentIdOrderBySubunitAscIdAsc(String equipmentId);
}
