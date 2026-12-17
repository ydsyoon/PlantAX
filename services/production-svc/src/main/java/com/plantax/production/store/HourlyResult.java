package com.plantax.production.store;

import com.plantax.production.domain.ProductionFigures;
import java.time.Instant;

public record HourlyResult(Instant hour, ProductionFigures figures, int minutes, ResultSource source) {
}
