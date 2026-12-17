package com.plantax.common.event;

import java.util.Map;
import java.util.UUID;

public record PlantEvent(
        String eventId,
        long ts,
        String type,
        String source,
        String equipmentId,
        String refId,
        String message,
        Map<String, Object> payload) {

    public static final String TOPIC = "plant.event";

    public static PlantEvent of(String type, String source, String equipmentId, String refId, String message, Map<String, Object> payload) {
        return new PlantEvent(UUID.randomUUID().toString(), System.currentTimeMillis(), type, source, equipmentId, refId, message,
                payload == null ? Map.of() : payload);
    }
}
