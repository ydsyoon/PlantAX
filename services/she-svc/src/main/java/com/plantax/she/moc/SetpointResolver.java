package com.plantax.she.moc;

import com.plantax.common.web.ApiException;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

public final class SetpointResolver {

    public record Setpoint(String tag, double value) {
    }

    private static final Pattern ASSIGNMENT = Pattern.compile("^\\s*([A-Za-z0-9-]+\\.[A-Za-z0-9_]+)\\s*[=:]\\s*(-?\\d+(?:\\.\\d+)?)\\s*$");
    private static final Pattern NUMBER = Pattern.compile("-?\\d+(?:\\.\\d+)?");
    private static final Map<String, String> DEFAULT_TAG_BY_EQUIPMENT = Map.of(
            "H-101", "H-101.O2_SP",
            "C-101", "C-101.FEED_SP",
            "P-101", "C-101.FEED_SP");

    private SetpointResolver() {
    }

    public static Setpoint resolve(String explicitTag, String equipmentId, String after) {
        if (after == null || after.isBlank()) {
            throw unresolved("SETPOINT change requires an 'after' value");
        }
        Matcher assignment = ASSIGNMENT.matcher(after);
        if (assignment.matches()) {
            return new Setpoint(assignment.group(1), Double.parseDouble(assignment.group(2)));
        }
        Matcher number = NUMBER.matcher(after);
        if (!number.find()) {
            throw unresolved("Cannot read a numeric setpoint from '%s'".formatted(after));
        }
        String tag = Optional.ofNullable(explicitTag).filter(t -> !t.isBlank())
                .orElseGet(() -> DEFAULT_TAG_BY_EQUIPMENT.get(equipmentId));
        if (tag == null) {
            throw unresolved("No setpoint tag for equipment %s; provide setpointTag or 'TAG=value'".formatted(equipmentId));
        }
        return new Setpoint(tag, Double.parseDouble(number.group()));
    }

    private static ApiException unresolved(String message) {
        return new ApiException(HttpStatus.UNPROCESSABLE_CONTENT, "SETPOINT_UNRESOLVED", message);
    }
}
