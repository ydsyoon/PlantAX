package com.plantax.production.domain;

import java.util.Arrays;
import java.util.Optional;

public enum Product {
    LPG("C-101.LPG_FLOW", 2.5),
    NAPHTHA("C-101.NAPHTHA_FLOW", 15.0),
    KEROSENE("C-101.KERO_FLOW", 12.0),
    DIESEL("C-101.DIESEL_FLOW", 25.0),
    RESIDUE("C-101.RESID_FLOW", 45.2);

    private final String tag;
    private final double designYieldPct;

    Product(String tag, double designYieldPct) {
        this.tag = tag;
        this.designYieldPct = designYieldPct;
    }

    public String tag() {
        return tag;
    }

    public double designYieldPct() {
        return designYieldPct;
    }

    public static Optional<Product> forTag(String tag) {
        return Arrays.stream(values()).filter(p -> p.tag.equals(tag)).findFirst();
    }

    public static Optional<Product> parse(String name) {
        return Arrays.stream(values()).filter(p -> p.name().equalsIgnoreCase(name)).findFirst();
    }
}
