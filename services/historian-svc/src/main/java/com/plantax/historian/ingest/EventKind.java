package com.plantax.historian.ingest;

import com.plantax.historian.config.Topics;
import java.util.Map;
import java.util.Optional;

public enum EventKind {
    ANOMALY,
    GAS_ALARM,
    PPE,
    SOFTSENSOR,
    PLANT_EVENT;

    private static final Map<String, EventKind> BY_TOPIC = Map.of(
            Topics.ASSET_ANOMALY, ANOMALY,
            Topics.GAS_ALARM, GAS_ALARM,
            Topics.PPE_VIOLATION, PPE,
            Topics.SOFTSENSOR, SOFTSENSOR,
            Topics.PLANT_EVENT, PLANT_EVENT);

    public static Optional<EventKind> forTopic(String topic) {
        return Optional.ofNullable(BY_TOPIC.get(topic));
    }
}
