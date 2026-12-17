package com.plantax.she.gas;

import java.time.Instant;
import java.util.Optional;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

public final class GasPayloadParser {

    public static final double MODBUS_SCALE = 10.0;

    public record Reading(String detectorId, Gas gas, double value, Instant ts) {
    }

    private GasPayloadParser() {
    }

    public static Optional<Reading> parse(String key, String payload, JsonMapper json, Instant receivedAt) {
        if (payload == null || payload.isBlank()) {
            return Optional.empty();
        }
        JsonNode root;
        try {
            root = json.readTree(payload);
        } catch (JacksonException malformed) {
            return Optional.empty();
        }
        Optional<Double> raw = rawValue(root);
        if (raw.isEmpty()) {
            return Optional.empty();
        }
        Optional<String[]> identity = fromTopic(key).or(() -> fromTagName(text(root, "tagName")));
        if (identity.isEmpty()) {
            return Optional.empty();
        }
        Optional<Gas> gas = Gas.parse(identity.get()[1]);
        if (gas.isEmpty()) {
            return Optional.empty();
        }
        JsonNode timestamp = root.isObject() ? root.get("timestamp") : null;
        Instant ts = timestamp != null && timestamp.isNumber() ? Instant.ofEpochMilli(timestamp.asLong()) : receivedAt;
        return Optional.of(new Reading(identity.get()[0], gas.get(), raw.get() / MODBUS_SCALE, ts));
    }

    static Optional<String[]> fromTopic(String key) {
        if (key == null) {
            return Optional.empty();
        }
        String[] parts = key.trim().split("/");
        if (parts.length >= 4 && "plantax".equals(parts[0]) && "gas".equals(parts[1]) && !parts[2].isBlank() && !parts[3].isBlank()) {
            return Optional.of(new String[] {parts[2], parts[3]});
        }
        return Optional.empty();
    }

    static Optional<String[]> fromTagName(String tagName) {
        if (tagName == null) {
            return Optional.empty();
        }
        int separator = tagName.lastIndexOf('.');
        if (separator <= 0 || separator == tagName.length() - 1) {
            return Optional.empty();
        }
        return Optional.of(new String[] {tagName.substring(0, separator), tagName.substring(separator + 1)});
    }

    private static Optional<Double> rawValue(JsonNode root) {
        JsonNode value = root.isObject() ? root.get("value") : root;
        return numeric(value);
    }

    private static Optional<Double> numeric(JsonNode node) {
        if (node == null || node.isNull()) {
            return Optional.empty();
        }
        if (node.isNumber()) {
            return Optional.of(node.asDouble());
        }
        if (node.isString()) {
            try {
                return Optional.of(Double.parseDouble(node.asString().trim()));
            } catch (NumberFormatException notNumeric) {
                return Optional.empty();
            }
        }
        if (node.isArray() && !node.isEmpty()) {
            JsonNode first = node.get(0);
            return first.isObject() ? numeric(first.get("value")) : numeric(first);
        }
        if (node.isObject()) {
            return numeric(node.get("value"));
        }
        return Optional.empty();
    }

    private static String text(JsonNode root, String field) {
        JsonNode node = root.isObject() ? root.get(field) : null;
        return node != null && node.isString() ? node.asString() : null;
    }
}
