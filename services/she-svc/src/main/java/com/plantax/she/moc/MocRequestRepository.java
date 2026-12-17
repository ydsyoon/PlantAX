package com.plantax.she.moc;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MocRequestRepository extends JpaRepository<MocRequest, Long> {

    Optional<MocRequest> findByMocNo(String mocNo);

    List<MocRequest> findAllByOrderByCreatedAtDesc();
}
