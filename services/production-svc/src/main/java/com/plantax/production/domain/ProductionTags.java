package com.plantax.production.domain;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

public final class ProductionTags {

    public static final String CRUDE_FEED = "C-101.FEED_FLOW";
    public static final String FUEL = "H-101.FUEL_FLOW";
    public static final Set<String> ALL = Stream.concat(Stream.of(CRUDE_FEED, FUEL), Arrays.stream(Product.values()).map(Product::tag))
            .collect(Collectors.toUnmodifiableSet());

    private ProductionTags() {
    }

    public static boolean isRelevant(String tag) {
        return ALL.contains(tag);
    }
}
