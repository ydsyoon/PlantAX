package com.plantax.production.store;

import com.plantax.production.config.ProductionProperties;
import com.plantax.production.domain.HourlyCalculator;
import com.plantax.production.domain.ProductionFigures;
import com.plantax.production.domain.TagMinute;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductionResultService {

    public static final String SYSTEM_USER = "system";

    private static final Logger log = LoggerFactory.getLogger(ProductionResultService.class);

    private final TagMinuteRepository tagMinuteRepository;
    private final ResultRepository resultRepository;
    private final ProductionProperties properties;
    private final Clock clock;
    private final Set<Instant> dirtyHours = ConcurrentHashMap.newKeySet();

    public ProductionResultService(TagMinuteRepository tagMinuteRepository, ResultRepository resultRepository,
                                   ProductionProperties properties, Clock clock) {
        this.tagMinuteRepository = tagMinuteRepository;
        this.resultRepository = resultRepository;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    public void acceptMinutes(Collection<TagMinute> minutes) {
        List<TagMinute> relevant = new ArrayList<>(minutes);
        tagMinuteRepository.upsert(relevant);
        relevant.forEach(minute -> dirtyHours.add(minute.bucket().truncatedTo(ChronoUnit.HOURS)));
    }

    @Scheduled(initialDelayString = "${plantax.production.recompute-interval-ms:15000}",
            fixedDelayString = "${plantax.production.recompute-interval-ms:15000}")
    public void recomputeDirtyHours() {
        if (dirtyHours.isEmpty()) {
            return;
        }
        Set<Instant> hours = new TreeSet<>();
        for (Instant hour : List.copyOf(dirtyHours)) {
            dirtyHours.remove(hour);
            hours.add(hour);
        }
        Set<LocalDate> days = new TreeSet<>();
        for (Instant hour : hours) {
            try {
                recomputeHour(hour);
                days.add(plantDate(hour));
            } catch (RuntimeException e) {
                dirtyHours.add(hour);
                log.warn("Hourly recompute failed for {}: {}", hour, e.getMessage());
            }
        }
        days.forEach(this::recomputeDay);
    }

    @Transactional
    public HourlyResult recomputeHour(Instant hour) {
        List<TagMinute> minutes = tagMinuteRepository.findBetween(hour, hour.plus(1, ChronoUnit.HOURS));
        HourlyCalculator.Result calculated = HourlyCalculator.calculate(minutes);
        HourlyResult result = new HourlyResult(hour, calculated.figures(), calculated.minutes(), ResultSource.LIVE);
        resultRepository.upsertHourly(result, properties.massBalanceThresholdPct(), SYSTEM_USER);
        return result;
    }

    @Transactional
    public DailyResult recomputeDay(LocalDate date) {
        List<HourlyResult> hourly = resultRepository.findHourly(startOfDay(date), startOfDay(date.plusDays(1)));
        ProductionFigures total = hourly.stream().map(HourlyResult::figures).reduce(ProductionFigures.EMPTY, ProductionFigures::plus);
        boolean live = hourly.stream().anyMatch(h -> h.source() == ResultSource.LIVE);
        DailyResult result = new DailyResult(date, total, hourly.size(), live ? ResultSource.LIVE : ResultSource.SEED);
        resultRepository.upsertDaily(result, properties.massBalanceThresholdPct(), SYSTEM_USER);
        return result;
    }

    public DailyResult todayResult() {
        LocalDate today = today();
        return resultRepository.findDaily(today)
                .orElseGet(() -> new DailyResult(today, ProductionFigures.EMPTY, 0, ResultSource.LIVE));
    }

    public List<HourlyResult> lastHours(int hours) {
        Instant currentHour = clock.instant().truncatedTo(ChronoUnit.HOURS);
        return resultRepository.findHourly(currentHour.minus(hours - 1L, ChronoUnit.HOURS), currentHour.plus(1, ChronoUnit.HOURS));
    }

    public List<DailyResult> lastDays(int days) {
        LocalDate today = today();
        return resultRepository.findDaily(today.minusDays(days - 1L), today);
    }

    @Scheduled(cron = "${plantax.production.cleanup-cron:0 17 3 * * *}")
    public void purgeOldMinutes() {
        int deleted = tagMinuteRepository.deleteOlderThan(clock.instant().minus(properties.minuteRetention()));
        log.info("Purged {} minute rows older than {}", deleted, properties.minuteRetention());
    }

    public LocalDate today() {
        return LocalDate.now(clock.withZone(properties.zone()));
    }

    public LocalDate plantDate(Instant instant) {
        return instant.atZone(properties.zone()).toLocalDate();
    }

    public Instant startOfDay(LocalDate date) {
        ZonedDateTime start = date.atStartOfDay(properties.zone());
        return start.toInstant();
    }

    public double massBalanceThresholdPct() {
        return properties.massBalanceThresholdPct();
    }
}
