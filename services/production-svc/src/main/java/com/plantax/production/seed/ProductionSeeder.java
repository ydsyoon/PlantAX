package com.plantax.production.seed;

import com.plantax.production.config.ProductionProperties;
import com.plantax.production.domain.Product;
import com.plantax.production.domain.ProductionFigures;
import com.plantax.production.plan.ProductionPlan;
import com.plantax.production.plan.ProductionPlanRepository;
import com.plantax.production.store.DailyResult;
import com.plantax.production.store.HourlyResult;
import com.plantax.production.store.ProductionResultService;
import com.plantax.production.store.ResultRepository;
import com.plantax.production.store.ResultSource;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Random;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class ProductionSeeder implements ApplicationRunner {

    public static final String SEED_USER = "seed";

    private static final Logger log = LoggerFactory.getLogger(ProductionSeeder.class);
    private static final double DESIGN_FEED_TPH = 450d;
    private static final double LOSS_FRACTION = 0.003d;
    private static final double FUEL_PER_FEED = 0.19d / (10d * 0.886d);
    private static final int PLAN_DAYS_AHEAD = 7;

    private final ProductionProperties properties;
    private final ResultRepository resultRepository;
    private final ProductionResultService resultService;
    private final ProductionPlanRepository planRepository;
    private final Clock clock;

    public ProductionSeeder(ProductionProperties properties, ResultRepository resultRepository, ProductionResultService resultService,
                            ProductionPlanRepository planRepository, Clock clock) {
        this.properties = properties;
        this.resultRepository = resultRepository;
        this.resultService = resultService;
        this.planRepository = planRepository;
        this.clock = clock;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (!properties.seedEnabled()) {
            return;
        }
        Random random = new Random(42);
        LocalDate today = resultService.today();
        if (resultRepository.countDaily() == 0 && resultRepository.countHourly() == 0) {
            seedDailyHistory(random, today);
            seedRecentHours(random, today);
            log.info("Seeded {} days of daily results and recent hourly results", properties.seedDays());
        }
        if (planRepository.count() == 0) {
            seedPlans(today);
        }
    }

    private void seedDailyHistory(Random random, LocalDate today) {
        double threshold = properties.massBalanceThresholdPct();
        for (int daysAgo = properties.seedDays(); daysAgo >= 2; daysAgo--) {
            ProductionFigures day = ProductionFigures.EMPTY;
            boolean bypassDay = daysAgo % 11 == 0;
            for (int hour = 0; hour < 24; hour++) {
                double feed = bypassDay && hour >= 8 && hour < 14 ? 380d : DESIGN_FEED_TPH;
                day = day.plus(hourFigures(random, feed));
            }
            resultRepository.upsertDaily(new DailyResult(today.minusDays(daysAgo), day, 24, ResultSource.SEED), threshold, SEED_USER);
        }
    }

    private void seedRecentHours(Random random, LocalDate today) {
        double threshold = properties.massBalanceThresholdPct();
        Instant start = resultService.startOfDay(today.minusDays(1));
        Instant currentHour = clock.instant().truncatedTo(ChronoUnit.HOURS);
        for (Instant hour = start; hour.isBefore(currentHour); hour = hour.plus(1, ChronoUnit.HOURS)) {
            resultRepository.upsertHourly(new HourlyResult(hour, hourFigures(random, DESIGN_FEED_TPH), 60, ResultSource.SEED), threshold, SEED_USER);
        }
        resultService.recomputeDay(today.minusDays(1));
        resultService.recomputeDay(today);
    }

    private void seedPlans(LocalDate today) {
        Instant now = clock.instant();
        double dailyFeed = DESIGN_FEED_TPH * 24;
        for (LocalDate date = today.minusDays(properties.seedDays()); !date.isAfter(today.plusDays(PLAN_DAYS_AHEAD)); date = date.plusDays(1)) {
            Map<String, Double> targets = new LinkedHashMap<>();
            for (Product product : Product.values()) {
                targets.put(product.name(), Math.round(dailyFeed * product.designYieldPct() / 100d * 10d) / 10d);
            }
            planRepository.save(new ProductionPlan(date, dailyFeed, targets, SEED_USER, now));
        }
    }

    static ProductionFigures hourFigures(Random random, double feedTph) {
        double feed = feedTph + random.nextGaussian() * 3.0;
        double output = feed * (1 - LOSS_FRACTION);
        EnumMap<Product, Double> raw = new EnumMap<>(Product.class);
        double rawSum = 0;
        for (Product product : Product.values()) {
            double share = product.designYieldPct() * (1 + random.nextGaussian() * 0.01);
            raw.put(product, share);
            rawSum += share;
        }
        EnumMap<Product, Double> products = new EnumMap<>(Product.class);
        for (Product product : Product.values()) {
            products.put(product, output * raw.get(product) / rawSum);
        }
        double fuel = feed * FUEL_PER_FEED * (1 + random.nextGaussian() * 0.005);
        return new ProductionFigures(feed, products, fuel);
    }
}
