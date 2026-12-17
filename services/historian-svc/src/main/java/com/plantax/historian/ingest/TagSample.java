package com.plantax.historian.ingest;

public record TagSample(String tag, long ts, double value, short quality) {

    public static TagSample good(String tag, long ts, double value) {
        return new TagSample(tag, ts, value, Quality.GOOD);
    }
}
