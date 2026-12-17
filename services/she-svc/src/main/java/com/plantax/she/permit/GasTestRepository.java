package com.plantax.she.permit;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GasTestRepository extends JpaRepository<GasTest, Long> {

    List<GasTest> findByPermitIdOrderByMeasuredAtAscIdAsc(Long permitId);

    Optional<GasTest> findFirstByPermitIdOrderByMeasuredAtDescIdDesc(Long permitId);
}
