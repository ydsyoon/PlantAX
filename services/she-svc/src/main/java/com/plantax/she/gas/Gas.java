package com.plantax.she.gas;

import java.util.Locale;
import java.util.Optional;

public enum Gas {
    H2S("ppm"),
    LEL("%LEL"),
    O2("%");

    private final String unit;

    Gas(String unit) {
        this.unit = unit;
    }

    public String unit() {
        return unit;
    }

    public static Optional<Gas> parse(String text) {
        if (text == null) {
            return Optional.empty();
        }
        String normalized = text.trim().toUpperCase(Locale.ROOT);
        for (Gas gas : values()) {
            if (gas.name().equals(normalized)) {
                return Optional.of(gas);
            }
        }
        return Optional.empty();
    }
}
