package com.plantax.asset.reliability;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

public final class ReliabilityCalculator {

    public record Failure(String equipmentId, String mode, Instant failedAt, Instant restoredAt) {

        double downtimeHours() {
            return Math.max(0, Duration.between(failedAt, restoredAt).toSeconds() / 3600.0);
        }
    }

    public record Result(String equipmentId, Double mtbfH, Double mttrH, double availabilityPct, int failures,
            double observedH) {
    }

    public record ParetoEntry(String mode, String description, long count, double cumulativePct) {
    }

    private ReliabilityCalculator() {
    }

    public static Result compute(String equipmentId, Instant observedFrom, Instant observedTo, List<Failure> failures) {
        double observedHours = Math.max(0, Duration.between(observedFrom, observedTo).toSeconds() / 3600.0);
        List<Failure> inWindow = failures.stream()
                .filter(f -> !f.failedAt().isBefore(observedFrom) && !f.failedAt().isAfter(observedTo))
                .toList();
        if (inWindow.isEmpty() || observedHours == 0) {
            return new Result(equipmentId, null, null, 100.0, 0, round(observedHours, 1));
        }
        double downtime = inWindow.stream().mapToDouble(Failure::downtimeHours).sum();
        double uptime = Math.max(0, observedHours - downtime);
        int count = inWindow.size();
        return new Result(equipmentId, round(uptime / count, 1), round(downtime / count, 2),
                round(uptime / observedHours * 100.0, 3), count, round(observedHours, 1));
    }

    public static List<ParetoEntry> pareto(List<String> modes) {
        Map<String, Long> counts = modes.stream().collect(Collectors.groupingBy(Function.identity(), Collectors.counting()));
        long total = modes.size();
        List<Map.Entry<String, Long>> sorted = counts.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .toList();
        List<ParetoEntry> result = new ArrayList<>();
        long running = 0;
        for (Map.Entry<String, Long> entry : sorted) {
            running += entry.getValue();
            result.add(new ParetoEntry(entry.getKey(), FailureMode.describe(entry.getKey()), entry.getValue(),
                    round(running * 100.0 / total, 1)));
        }
        result.sort(Comparator.comparingLong(ParetoEntry::count).reversed().thenComparing(ParetoEntry::mode));
        return result;
    }

    static double round(double value, int digits) {
        double factor = Math.pow(10, digits);
        return Math.round(value * factor) / factor;
    }
}
