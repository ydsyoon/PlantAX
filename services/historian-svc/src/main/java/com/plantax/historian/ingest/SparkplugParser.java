package com.plantax.historian.ingest;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class SparkplugParser {

    private final JsonMapper jsonMapper;

    public SparkplugParser(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    public SparkplugMessage parse(String topic, String json) {
        JsonNode root = jsonMapper.readTree(json);
        TopicParts parts = TopicParts.of(topic);
        long payloadTs = root.path("timestamp").asLong(System.currentTimeMillis());
        Double simClockH = root.path("simClockH").isNumber() ? root.path("simClockH").asDouble() : null;
        boolean historical = root.path("historical").asBoolean(false);
        String edge = parts.edgeNode() != null ? parts.edgeNode() : textOrNull(root.path("edge"));
        String device = parts.device() != null ? parts.device() : textOrNull(root.path("device"));
        List<TagSample> samples = new ArrayList<>();
        Map<String, String> units = new LinkedHashMap<>();
        for (JsonNode metric : root.path("metrics")) {
            String name = textOrNull(metric.path("name"));
            if (!isTagMetric(name)) {
                continue;
            }
            String unit = unitOf(metric.path("properties"));
            if (unit != null) {
                units.put(name, unit);
            }
            Double value = numericValue(metric.path("value"));
            if (value == null) {
                continue;
            }
            long ts = metric.path("timestamp").isNumber() ? metric.path("timestamp").asLong() : payloadTs;
            short quality = Quality.fromSparkplug(textOrNull(metric.path("quality")));
            samples.add(new TagSample(name, ts, value, quality));
        }
        SparkplugMessage.Type type = parts.type() != null ? parts.type() : inferType(samples);
        return new SparkplugMessage(type, edge, device, payloadTs, simClockH, historical, List.copyOf(samples), Map.copyOf(units));
    }

    static boolean isTagMetric(String name) {
        if (name == null || name.isBlank()) {
            return false;
        }
        return !name.equals("bdSeq") && !name.contains("/");
    }

    static Double numericValue(JsonNode value) {
        if (value.isNumber()) {
            double v = value.asDouble();
            return Double.isFinite(v) ? v : null;
        }
        if (value.isBoolean()) {
            return value.asBoolean() ? 1d : 0d;
        }
        if (value.isString()) {
            try {
                double v = Double.parseDouble(value.asString().trim());
                return Double.isFinite(v) ? v : null;
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    private static String unitOf(JsonNode properties) {
        JsonNode unit = properties.path("unit");
        if (unit.isString()) {
            return unit.asString();
        }
        if (unit.path("value").isString()) {
            return unit.path("value").asString();
        }
        return null;
    }

    private static SparkplugMessage.Type inferType(List<TagSample> samples) {
        return samples.isEmpty() ? SparkplugMessage.Type.UNKNOWN : SparkplugMessage.Type.DDATA;
    }

    private static String textOrNull(JsonNode node) {
        return node.isString() ? node.asString() : null;
    }

    record TopicParts(SparkplugMessage.Type type, String edgeNode, String device) {

        static TopicParts of(String topic) {
            if (topic == null || !topic.startsWith("spBv1.0/")) {
                return new TopicParts(null, null, null);
            }
            String[] segments = topic.split("/");
            if (segments.length >= 2 && segments[1].equals("STATE")) {
                return new TopicParts(SparkplugMessage.Type.STATE, null, null);
            }
            if (segments.length < 4) {
                return new TopicParts(null, null, null);
            }
            SparkplugMessage.Type type;
            try {
                type = SparkplugMessage.Type.valueOf(segments[2]);
            } catch (IllegalArgumentException e) {
                type = SparkplugMessage.Type.UNKNOWN;
            }
            return new TopicParts(type, segments[3], segments.length > 4 ? segments[4] : null);
        }
    }
}
