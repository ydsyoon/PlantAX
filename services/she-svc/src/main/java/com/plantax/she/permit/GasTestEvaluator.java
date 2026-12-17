package com.plantax.she.permit;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class GasTestEvaluator {

    public static final double H2S_LIMIT_PPM = 10.0;
    public static final double LEL_LIMIT_PCT = 10.0;
    public static final double LEL_LIMIT_HOT_PCT = 1.0;
    public static final double O2_MIN_PCT = 19.5;
    public static final double O2_MAX_PCT = 23.5;

    public record Result(boolean passed, List<String> violations) {
    }

    private GasTestEvaluator() {
    }

    public static Result evaluate(WorkType workType, double h2sPpm, double lelPct, double o2Pct) {
        List<String> violations = new ArrayList<>();
        if (h2sPpm >= H2S_LIMIT_PPM) {
            violations.add("H2S %sppm ≥ %sppm".formatted(measured(h2sPpm), limit(H2S_LIMIT_PPM)));
        }
        double lelLimit = workType == WorkType.HOT ? LEL_LIMIT_HOT_PCT : LEL_LIMIT_PCT;
        if (lelPct >= lelLimit) {
            violations.add("LEL %s%% ≥ %s%%".formatted(measured(lelPct), limit(lelLimit)));
        }
        if (o2Pct < O2_MIN_PCT) {
            violations.add("O2 %s%% < %s%%".formatted(measured(o2Pct), limit(O2_MIN_PCT)));
        } else if (o2Pct > O2_MAX_PCT) {
            violations.add("O2 %s%% > %s%%".formatted(measured(o2Pct), limit(O2_MAX_PCT)));
        }
        return new Result(violations.isEmpty(), List.copyOf(violations));
    }

    private static String measured(double value) {
        return String.format(Locale.ROOT, "%.1f", value);
    }

    private static String limit(double value) {
        return BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
    }
}
