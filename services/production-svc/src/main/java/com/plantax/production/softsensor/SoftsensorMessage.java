package com.plantax.production.softsensor;

import tools.jackson.databind.JsonNode;

public record SoftsensorMessage(Long ts, Double simClockH, String unit, String target, Double value, Double ciLo, Double ciHi,
                                String modelVersion, JsonNode shap) {
}
