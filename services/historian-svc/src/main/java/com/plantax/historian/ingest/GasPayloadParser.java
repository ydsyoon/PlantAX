package com.plantax.historian.ingest;

import java.util.Locale;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class GasPayloadParser {

    public static final double SCALE = 10d;

    private static final Pattern TOPIC = Pattern.compile("^plantax/gas/([^/]+)/([^/]+)$");
    private static final Pattern TAG_NAME = Pattern.compile("(?i)^.*?(GD)[-_]?(\\d+)[._/\\- ]+(H2S|LEL|O2)$");

    private final JsonMapper jsonMapper;

    public GasPayloadParser(JsonMapper jsonMapper) {
        this.jsonMapper = jsonMapper;
    }

    public Optional<TagSample> parse(String topic, String json, long receivedAt) {
        JsonNode parsed = jsonMapper.readTree(json);
        JsonNode root = parsed.isArray() ? parsed.path(0) : parsed;
        Double raw = rawValue(root.path("value"));
        if (raw == null) {
            return Optional.empty();
        }
        String tagName = root.path("tagName").isString() ? root.path("tagName").asString() : null;
        Optional<String> tag = tagFromTopic(topic).or(() -> tagFromTagName(tagName));
        if (tag.isEmpty()) {
            return Optional.empty();
        }
        long ts = root.path("timestamp").isNumber() ? root.path("timestamp").asLong() : receivedAt;
        return Optional.of(TagSample.good(tag.get(), ts, raw / SCALE));
    }

    static Double rawValue(JsonNode value) {
        if (value.isArray()) {
            if (value.isEmpty()) {
                return null;
            }
            JsonNode first = value.path(0);
            return rawValue(first.isObject() ? first.path("value") : first);
        }
        if (value.isObject()) {
            return rawValue(value.path("value"));
        }
        return SparkplugParser.numericValue(value);
    }

    static Optional<String> tagFromTopic(String topic) {
        if (topic == null) {
            return Optional.empty();
        }
        Matcher matcher = TOPIC.matcher(topic.trim());
        if (!matcher.matches()) {
            return Optional.empty();
        }
        return Optional.of(normalizeDetector(matcher.group(1)) + "." + matcher.group(2).toUpperCase(Locale.ROOT));
    }

    static Optional<String> tagFromTagName(String tagName) {
        if (tagName == null) {
            return Optional.empty();
        }
        Matcher matcher = TAG_NAME.matcher(tagName.trim());
        if (!matcher.matches()) {
            return Optional.empty();
        }
        return Optional.of("GD-" + matcher.group(2) + "." + matcher.group(3).toUpperCase(Locale.ROOT));
    }

    private static String normalizeDetector(String detectorId) {
        String upper = detectorId.toUpperCase(Locale.ROOT);
        Matcher matcher = Pattern.compile("^GD[-_]?(\\d+)$").matcher(upper);
        return matcher.matches() ? "GD-" + matcher.group(1) : upper;
    }
}
