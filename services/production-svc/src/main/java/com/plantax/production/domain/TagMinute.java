package com.plantax.production.domain;

import java.time.Instant;

public record TagMinute(String tag, Instant bucket, double avg, double min, double max, long count) {
}
