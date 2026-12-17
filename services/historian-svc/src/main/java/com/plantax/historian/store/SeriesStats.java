package com.plantax.historian.store;

public record SeriesStats(long rows, long tags, Long firstTs, Long lastTs, long gapsOver5s) {
}
