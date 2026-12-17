package com.plantax.historian.store;

import tools.jackson.databind.JsonNode;

public record PlantEventRecord(String kind, long ts, JsonNode payload) {
}
