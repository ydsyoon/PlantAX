package com.plantax.production.softsensor;

import java.time.Instant;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import tools.jackson.databind.JsonNode;

public record LabSample(String sampleId, Instant sampleTs, Double simClockH, double t95) {

    private static final Pattern SEQUENCE = Pattern.compile("(\\d+)$");

    public static Optional<LabSample> from(JsonNode node) {
        if (node == null || !node.path("sampleId").isString() || !node.path("t95").isNumber()) {
            return Optional.empty();
        }
        Instant sampleTs = parseTs(node.path("sampleTs"));
        if (sampleTs == null) {
            return Optional.empty();
        }
        Double simClockH = node.path("simClockH").isNumber() ? node.path("simClockH").asDouble() : null;
        return Optional.of(new LabSample(node.path("sampleId").asString(), sampleTs, simClockH, node.path("t95").asDouble()));
    }

    public OptionalLong sequence() {
        Matcher matcher = SEQUENCE.matcher(sampleId);
        return matcher.find() ? OptionalLong.of(Long.parseLong(matcher.group(1))) : OptionalLong.empty();
    }

    static Instant parseTs(JsonNode ts) {
        if (ts.isNumber()) {
            return Instant.ofEpochMilli(ts.asLong());
        }
        if (ts.isString()) {
            String text = ts.asString().trim();
            try {
                return Instant.parse(text);
            } catch (RuntimeException e) {
                try {
                    return Instant.ofEpochMilli(Long.parseLong(text));
                } catch (NumberFormatException ignored) {
                    return null;
                }
            }
        }
        return null;
    }
}
