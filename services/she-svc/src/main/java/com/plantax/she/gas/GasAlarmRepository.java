package com.plantax.she.gas;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface GasAlarmRepository extends JpaRepository<GasAlarm, String> {

    Optional<GasAlarm> findFirstByDetectorIdAndGasAndStateInOrderByRaisedAtDesc(String detectorId, Gas gas, Collection<AlarmState> states);

    List<GasAlarm> findByDetectorIdAndStateIn(String detectorId, Collection<AlarmState> states);

    List<GasAlarm> findByStateInOrderByRaisedAtDesc(Collection<AlarmState> states);

    List<GasAlarm> findTop200ByOrderByRaisedAtDesc();

    long countByRaisedAtGreaterThanEqualAndRaisedAtLessThan(Instant from, Instant to);
}
