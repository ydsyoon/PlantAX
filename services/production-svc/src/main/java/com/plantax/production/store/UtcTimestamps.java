package com.plantax.production.store;

import java.sql.Timestamp;
import java.time.Instant;

public final class UtcTimestamps {

    private UtcTimestamps() {
    }

    public static Timestamp of(Instant instant) {
        return instant == null ? null : Timestamp.from(instant);
    }

    public static Instant toInstant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }
}
