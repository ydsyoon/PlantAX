package com.plantax.asset.equipment;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface EquipmentRepository extends JpaRepository<Equipment, String> {

    List<Equipment> findAllByOrderByIdAsc();
}
