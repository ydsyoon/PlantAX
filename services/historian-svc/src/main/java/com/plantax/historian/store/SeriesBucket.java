package com.plantax.historian.store;

import java.util.Arrays;
import java.util.Optional;

public enum SeriesBucket {
    RAW("raw"),
    TEN_SECONDS("10s"),
    ONE_MINUTE("1m"),
    ONE_HOUR("1h");

    private final String code;

    SeriesBucket(String code) {
        this.code = code;
    }

    public String code() {
        return code;
    }

    public static Optional<SeriesBucket> fromCode(String code) {
        return Arrays.stream(values()).filter(b -> b.code.equalsIgnoreCase(code)).findFirst();
    }
}
