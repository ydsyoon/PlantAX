package com.plantax.historian.live;

import java.util.Map;

public record TagSnapshot(long ts, Double simClockH, Map<String, Double> values) {
}
