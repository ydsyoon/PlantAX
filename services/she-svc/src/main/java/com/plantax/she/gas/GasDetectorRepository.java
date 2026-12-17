package com.plantax.she.gas;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GasDetectorRepository extends JpaRepository<GasDetector, String> {

    List<GasDetector> findAllByOrderByIdAsc();
}
