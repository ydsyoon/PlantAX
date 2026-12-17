package com.plantax.she.permit;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PermitRepository extends JpaRepository<Permit, Long> {

    Optional<Permit> findByPermitNo(String permitNo);

    List<Permit> findAllByOrderByCreatedAtDesc();

    List<Permit> findByStatusInOrderByCreatedAtDesc(Collection<PermitStatus> statuses);

    List<Permit> findByEquipmentIdAndStatusIn(String equipmentId, Collection<PermitStatus> statuses);

    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(Instant from, Instant to);
}
