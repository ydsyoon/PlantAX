package com.plantax.she.support;

import java.util.List;
import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

public final class JsonStrings {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {
    };

    private JsonStrings() {
    }

    public static String write(Object value) {
        return JSON.writeValueAsString(value);
    }

    public static List<String> readList(String stored) {
        if (stored == null || stored.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(stored, STRING_LIST);
        } catch (JacksonException unreadable) {
            return List.of();
        }
    }

    public static <T> List<T> readList(String stored, TypeReference<List<T>> type) {
        if (stored == null || stored.isBlank()) {
            return List.of();
        }
        try {
            return JSON.readValue(stored, type);
        } catch (JacksonException unreadable) {
            return List.of();
        }
    }
}
