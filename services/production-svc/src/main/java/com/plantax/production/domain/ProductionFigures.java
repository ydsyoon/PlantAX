package com.plantax.production.domain;

import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;

public record ProductionFigures(double crudeT, Map<Product, Double> productsT, double fuelT) {

    public static final ProductionFigures EMPTY = new ProductionFigures(0, Map.of(), 0);

    public ProductionFigures {
        EnumMap<Product, Double> copy = new EnumMap<>(Product.class);
        for (Product product : Product.values()) {
            copy.put(product, productsT.getOrDefault(product, 0d));
        }
        productsT = Collections.unmodifiableMap(copy);
    }

    public double productT(Product product) {
        return productsT.get(product);
    }

    public double outT() {
        return productsT.values().stream().mapToDouble(Double::doubleValue).sum();
    }

    public double lossT() {
        return crudeT - outT();
    }

    public double imbalancePct() {
        return crudeT <= 0 ? 0 : lossT() / crudeT * 100d;
    }

    public boolean massBalanceAlarm(double thresholdPct) {
        return crudeT > 0 && Math.abs(imbalancePct()) > thresholdPct;
    }

    public double yieldPct(Product product) {
        return crudeT <= 0 ? 0 : productT(product) / crudeT * 100d;
    }

    public double fuelIntensity() {
        return crudeT <= 0 ? 0 : fuelT / crudeT * 1000d;
    }

    public ProductionFigures plus(ProductionFigures other) {
        EnumMap<Product, Double> sum = new EnumMap<>(Product.class);
        for (Product product : Product.values()) {
            sum.put(product, productT(product) + other.productT(product));
        }
        return new ProductionFigures(crudeT + other.crudeT, sum, fuelT + other.fuelT);
    }
}
