package com.plantax.she.permit;

import com.plantax.common.web.ApiException;
import com.plantax.she.support.PlantClock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;

public final class FlexibleTime {

    private FlexibleTime() {
    }

    public static Instant parse(String field, String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String text = value.trim();
        try {
            if (text.chars().allMatch(Character::isDigit)) {
                return Instant.ofEpochMilli(Long.parseLong(text));
            }
            if (text.endsWith("Z") || text.matches(".*[+-]\\d{2}:\\d{2}$")) {
                return OffsetDateTime.parse(text).toInstant();
            }
            return LocalDateTime.parse(text).atZone(PlantClock.PLANT_ZONE).toInstant();
        } catch (DateTimeParseException | NumberFormatException invalid) {
            throw ApiException.badRequest("INVALID_TIME", "Cannot parse %s '%s' as ISO-8601 or epoch millis".formatted(field, value));
        }
    }
}
