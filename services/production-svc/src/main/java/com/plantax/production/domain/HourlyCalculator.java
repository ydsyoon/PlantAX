package com.plantax.production.domain;

import java.util.Collection;
import java.util.EnumMap;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;

public final class HourlyCalculator {

    private static final double MINUTES_PER_HOUR = 60d;

    private HourlyCalculator() {
    }

    public static Result calculate(Collection<TagMinute> minutes) {
        double crude = 0;
        double fuel = 0;
        EnumMap<Product, Double> products = new EnumMap<>(Product.class);
        Set<Long> feedMinutes = new HashSet<>();
        for (TagMinute minute : minutes) {
            double tonnes = minute.avg() / MINUTES_PER_HOUR;
            if (ProductionTags.CRUDE_FEED.equals(minute.tag())) {
                crude += tonnes;
                feedMinutes.add(minute.bucket().toEpochMilli());
                continue;
            }
            if (ProductionTags.FUEL.equals(minute.tag())) {
                fuel += tonnes;
                continue;
            }
            Optional<Product> product = Product.forTag(minute.tag());
            if (product.isPresent()) {
                products.merge(product.get(), tonnes, Double::sum);
            }
        }
        return new Result(new ProductionFigures(crude, products, fuel), feedMinutes.size());
    }

    public record Result(ProductionFigures figures, int minutes) {
    }
}
