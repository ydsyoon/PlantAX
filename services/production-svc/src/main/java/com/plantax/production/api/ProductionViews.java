package com.plantax.production.api;

import com.plantax.production.domain.Product;
import com.plantax.production.domain.ProductionFigures;
import com.plantax.production.plan.PlanView;
import java.util.LinkedHashMap;
import java.util.Map;

public final class ProductionViews {

    private ProductionViews() {
    }

    public record MassBalance(double inT, double outT, double lossT, double imbalancePct, boolean alarm) {

        static MassBalance of(ProductionFigures figures, double thresholdPct) {
            return new MassBalance(round(figures.crudeT(), 2), round(figures.outT(), 2), round(figures.lossT(), 2),
                    round(figures.imbalancePct(), 3), figures.massBalanceAlarm(thresholdPct));
        }
    }

    public record Energy(double fuelT, double fuelIntensity) {

        static Energy of(ProductionFigures figures) {
            return new Energy(round(figures.fuelT(), 2), round(figures.fuelIntensity(), 3));
        }
    }

    public record Kpi(String date, double crudeFeedT, Map<String, Double> products, Map<String, Double> yieldPct,
                      MassBalance massBalance, Energy energy) {

        static Kpi of(String date, ProductionFigures figures, double thresholdPct) {
            return new Kpi(date, round(figures.crudeT(), 2), ProductionViews.products(figures), ProductionViews.yields(figures), MassBalance.of(figures, thresholdPct),
                    Energy.of(figures));
        }
    }

    public record DailyResultView(String date, double crudeFeedT, Map<String, Double> products, Map<String, Double> yieldPct,
                                  MassBalance massBalance, Energy energy, int hours, String source, PlanProgress plan) {
    }

    public record PlanProgress(double crudeFeedT, Double achievementPct, Map<String, Double> targets) {

        static PlanProgress of(PlanView plan, ProductionFigures actual) {
            if (plan == null) {
                return null;
            }
            Double achievement = plan.crudeFeedT() <= 0 ? null : round(actual.crudeT() / plan.crudeFeedT() * 100d, 2);
            return new PlanProgress(plan.crudeFeedT(), achievement, plan.targets());
        }
    }

    public record MassBalanceHour(String hour, double inT, double outT, double imbalancePct, boolean alarm) {
    }

    static Map<String, Double> products(ProductionFigures figures) {
        Map<String, Double> products = new LinkedHashMap<>();
        for (Product product : Product.values()) {
            products.put(product.name(), round(figures.productT(product), 2));
        }
        return products;
    }

    static Map<String, Double> yields(ProductionFigures figures) {
        Map<String, Double> yields = new LinkedHashMap<>();
        for (Product product : Product.values()) {
            yields.put(product.name(), round(figures.yieldPct(product), 3));
        }
        return yields;
    }

    static double round(double value, int scale) {
        double factor = Math.pow(10, scale);
        return Math.round(value * factor) / factor;
    }
}
