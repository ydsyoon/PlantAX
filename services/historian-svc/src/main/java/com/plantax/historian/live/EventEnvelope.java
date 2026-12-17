package com.plantax.historian.live;

import tools.jackson.databind.JsonNode;

public record EventEnvelope(String kind, long ts, JsonNode payload) {
}
