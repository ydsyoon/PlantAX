package com.plantax.production.store;

import com.plantax.production.domain.ProductionFigures;
import java.time.LocalDate;

public record DailyResult(LocalDate date, ProductionFigures figures, int hours, ResultSource source) {
}
