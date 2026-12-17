package com.plantax.historian.store;

public record TagMinuteAggregate(String tag, long bucket, double avg, double min, double max, long count) {
}
