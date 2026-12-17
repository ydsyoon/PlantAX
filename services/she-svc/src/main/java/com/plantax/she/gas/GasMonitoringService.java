package com.plantax.she.gas;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.CurrentUser;
import com.plantax.she.support.PlantEventPublisher;
import java.time.Clock;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional
public class GasMonitoringService {

    public static final String ALARM_TOPIC = "she.gas.alarm";
    static final Set<AlarmState> ACTIVE_STATES = EnumSet.of(AlarmState.RAISED, AlarmState.ESCALATED);

    private final GasDetectorRepository detectors;
    private final GasAlarmRepository alarms;
    private final PlantEventPublisher publisher;
    private final Clock clock;

    public GasMonitoringService(GasDetectorRepository detectors, GasAlarmRepository alarms, PlantEventPublisher publisher, Clock clock) {
        this.detectors = detectors;
        this.alarms = alarms;
        this.publisher = publisher;
        this.clock = clock;
    }

    public Optional<GasViews.AlarmMessage> onReading(GasPayloadParser.Reading reading) {
        GasDetector detector = detectors.findById(reading.detectorId())
                .orElseGet(() -> detectors.save(new GasDetector(reading.detectorId(), reading.detectorId(), 0, 0)));
        detector.record(reading.gas(), reading.value(), reading.ts());
        Optional<GasAlarm> active = alarms.findFirstByDetectorIdAndGasAndStateInOrderByRaisedAtDesc(reading.detectorId(), reading.gas(), ACTIVE_STATES);
        active.ifPresent(alarm -> alarm.observe(reading.value(), reading.ts()));
        Optional<GasAlarmPolicy.Transition> transition = GasAlarmPolicy.next(
                active.map(GasAlarm::getLevel).orElse(null), active.map(GasAlarm::getThreshold).orElse(null), reading.gas(), reading.value());
        Optional<GasViews.AlarmMessage> published = transition.map(change -> {
            GasAlarm alarm = switch (change.state()) {
                case RAISED -> alarms.save(GasAlarm.raise(reading.detectorId(), reading.gas(), reading.value(), change.level(),
                        change.threshold(), reading.ts()));
                case ESCALATED -> {
                    GasAlarm existing = active.orElseThrow();
                    existing.escalate(change.level(), change.threshold(), reading.ts());
                    yield existing;
                }
                case CLEARED -> {
                    GasAlarm existing = active.orElseThrow();
                    existing.clear(reading.ts());
                    yield existing;
                }
            };
            GasViews.AlarmMessage message = GasViews.AlarmMessage.of(alarm);
            publisher.sendJson(ALARM_TOPIC, alarm.getDetectorId(), message);
            return message;
        });
        alarms.flush();
        detector.changeLevel(alarms.findByDetectorIdAndStateIn(detector.getId(), ACTIVE_STATES).stream()
                .map(GasAlarm::getLevel).reduce(GasLevel.NORMAL, GasLevel::max));
        return published;
    }

    @Transactional(readOnly = true)
    public List<GasViews.DetectorView> detectors() {
        return detectors.findAllByOrderByIdAsc().stream().map(GasViews.DetectorView::of).toList();
    }

    @Transactional(readOnly = true)
    public List<GasViews.AlarmView> alarms(Boolean activeOnly) {
        List<GasAlarm> found = Boolean.TRUE.equals(activeOnly)
                ? alarms.findByStateInOrderByRaisedAtDesc(ACTIVE_STATES)
                : alarms.findTop200ByOrderByRaisedAtDesc();
        return found.stream().map(GasViews.AlarmView::of).toList();
    }

    public GasViews.AlarmView acknowledge(String alarmId, CurrentUser user) {
        GasAlarm alarm = alarms.findById(alarmId).orElseThrow(() -> ApiException.notFound("Gas alarm", alarmId));
        alarm.acknowledge(user.id(), clock.instant());
        return GasViews.AlarmView.of(alarm);
    }
}
