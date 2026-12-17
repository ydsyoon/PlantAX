package com.plantax.she.incident;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface IncidentRepository extends JpaRepository<Incident, Long> {

    List<Incident> findAllByOrderByOccurredAtDesc();

    long countByOccurredAtGreaterThanEqualAndOccurredAtLessThan(Instant from, Instant to);
}
