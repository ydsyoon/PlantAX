package com.plantax.she.permit;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface LotoPointRepository extends JpaRepository<LotoPoint, Long> {

    List<LotoPoint> findByPermitIdOrderByIdAsc(Long permitId);

    long countByPermitId(Long permitId);
}
