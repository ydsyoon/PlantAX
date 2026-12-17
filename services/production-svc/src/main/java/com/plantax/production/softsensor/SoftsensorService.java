package com.plantax.production.softsensor;

import com.plantax.common.event.PlantEvent;
import com.plantax.production.config.ProductionProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Limit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class SoftsensorService {

    public static final String RETRAIN_EVENT_TYPE = "SOFTSENSOR_RETRAIN";
    public static final String DEFAULT_UNIT = "CDU-1";
    public static final String DEFAULT_TARGET = "NAPHTHA_T95";

    private static final Logger log = LoggerFactory.getLogger(SoftsensorService.class);
    private static final Duration REMATCH_WINDOW = Duration.ofHours(6);

    private final SoftsensorPredictionRepository predictionRepository;
    private final LabResultRepository labResultRepository;
    private final PlantEventPublisher eventPublisher;
    private final ProductionProperties properties;
    private final JsonMapper jsonMapper;
    private final Clock clock;
    private final AtomicReference<Instant> lastRetrainEventAt = new AtomicReference<>();

    public SoftsensorService(SoftsensorPredictionRepository predictionRepository, LabResultRepository labResultRepository,
                             PlantEventPublisher eventPublisher, ProductionProperties properties, JsonMapper jsonMapper, Clock clock) {
        this.predictionRepository = predictionRepository;
        this.labResultRepository = labResultRepository;
        this.eventPublisher = eventPublisher;
        this.properties = properties;
        this.jsonMapper = jsonMapper;
        this.clock = clock;
    }

    @Transactional
    public void recordPrediction(SoftsensorMessage message) {
        if (message.value() == null) {
            return;
        }
        Instant now = clock.instant();
        Instant ts = message.ts() == null ? now : Instant.ofEpochMilli(message.ts());
        String shapJson = message.shap() == null || message.shap().isNull() ? null : jsonMapper.writeValueAsString(message.shap());
        predictionRepository.save(new SoftsensorPrediction(ts, message.simClockH(),
                message.unit() == null ? DEFAULT_UNIT : message.unit(),
                message.target() == null ? DEFAULT_TARGET : message.target(),
                message.value(), message.ciLo(), message.ciHi(), message.modelVersion(), shapJson, now));
    }

    @Transactional
    public boolean recordLab(LabSample sample) {
        if (labResultRepository.existsById(sample.sampleId())) {
            return false;
        }
        Instant now = clock.instant();
        LabResult result = new LabResult(sample.sampleId(), sample.sampleTs(), sample.simClockH(), sample.t95(), "system", now);
        nearestPrediction(sample.sampleTs()).ifPresent(prediction -> result.matchPrediction(prediction, now));
        labResultRepository.save(result);
        if (result.isMatched()) {
            evaluateMape();
        }
        return true;
    }

    @Scheduled(initialDelay = 60_000, fixedDelay = 60_000)
    @Transactional
    public void rematchPendingLabResults() {
        Instant now = clock.instant();
        boolean matchedAny = false;
        for (LabResult pending : labResultRepository.findByPredictedT95IsNullAndSampleTsGreaterThanEqual(now.minus(REMATCH_WINDOW))) {
            Optional<SoftsensorPrediction> prediction = nearestPrediction(pending.getSampleTs());
            if (prediction.isPresent()) {
                pending.matchPrediction(prediction.get(), now);
                matchedAny = true;
            }
        }
        if (matchedAny) {
            evaluateMape();
        }
    }

    @Scheduled(cron = "${plantax.production.cleanup-cron:0 17 3 * * *}")
    @Transactional
    public void purgeOldPredictions() {
        int deleted = predictionRepository.deleteOlderThan(clock.instant().minus(properties.predictionRetention()));
        log.info("Purged {} soft-sensor predictions", deleted);
    }

    public Optional<SoftsensorPrediction> nearestPrediction(Instant ts) {
        long toleranceMs = properties.labMatchTolerance().toMillis();
        Optional<SoftsensorPrediction> before = predictionRepository.findFirstByTsLessThanEqualOrderByTsDesc(ts);
        Optional<SoftsensorPrediction> after = predictionRepository.findFirstByTsGreaterThanEqualOrderByTsAsc(ts);
        return Stream.of(before, after)
                .flatMap(Optional::stream)
                .filter(p -> Math.abs(Duration.between(p.getTs(), ts).toMillis()) <= toleranceMs)
                .min(Comparator.comparingLong(p -> Math.abs(Duration.between(p.getTs(), ts).toMillis())));
    }

    public MapeSummary currentMape() {
        List<LabResult> matched = labResultRepository.findByErrorPctIsNotNullOrderBySampleTsDesc(Limit.of(properties.mapeWindow()));
        if (matched.isEmpty()) {
            return new MapeSummary(null, 0, properties.mapeThresholdPct(), false);
        }
        double mape = matched.stream().mapToDouble(LabResult::getErrorPct).average().orElse(0);
        boolean exceeded = matched.size() >= properties.mapeMinSamples() && mape > properties.mapeThresholdPct();
        return new MapeSummary(mape, matched.size(), properties.mapeThresholdPct(), exceeded);
    }

    void evaluateMape() {
        MapeSummary summary = currentMape();
        if (!summary.retrainRecommended()) {
            return;
        }
        Instant now = clock.instant();
        Instant last = lastRetrainEventAt.get();
        if (last != null && Duration.between(last, now).compareTo(properties.retrainCooldown()) < 0) {
            return;
        }
        if (!lastRetrainEventAt.compareAndSet(last, now)) {
            return;
        }
        String modelVersion = predictionRepository.findFirstByOrderByTsDesc().map(SoftsensorPrediction::getModelVersion).orElse(null);
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("unit", DEFAULT_UNIT);
        payload.put("target", DEFAULT_TARGET);
        payload.put("mapePct", round(summary.mapePct(), 3));
        payload.put("thresholdPct", summary.thresholdPct());
        payload.put("samples", summary.samples());
        payload.put("modelVersion", modelVersion);
        String message = String.format("소프트센서 MAPE %.2f%% > %.1f%% — 재학습 필요", summary.mapePct(), summary.thresholdPct());
        eventPublisher.publish(PlantEvent.of(RETRAIN_EVENT_TYPE, PlantEventPublisher.SOURCE, "C-101", modelVersion, message, payload));
        log.warn(message);
    }

    public List<SeriesPoint> series(int hours) {
        Instant from = clock.instant().minus(Duration.ofHours(hours));
        List<SoftsensorPrediction> predictions = predictionRepository.findByTsGreaterThanEqualOrderByTsAsc(from);
        List<LabResult> labs = labResultRepository.findBySampleTsGreaterThanEqualOrderBySampleTsAsc(from);
        Map<Long, Double> labByPrediction = new LinkedHashMap<>();
        List<SeriesPoint> labOnly = new ArrayList<>();
        for (LabResult lab : labs) {
            Optional<SoftsensorPrediction> nearest = closest(predictions, lab.getSampleTs());
            if (nearest.isPresent()) {
                labByPrediction.put(nearest.get().getId(), lab.getT95());
            } else {
                labOnly.add(new SeriesPoint(lab.getSampleTs().toEpochMilli(), null, null, null, lab.getT95()));
            }
        }
        List<SeriesPoint> points = new ArrayList<>(predictions.size() + labOnly.size());
        for (SoftsensorPrediction p : predictions) {
            points.add(new SeriesPoint(p.getTs().toEpochMilli(), p.getValue(), p.getCiLo(), p.getCiHi(), labByPrediction.get(p.getId())));
        }
        points.addAll(labOnly);
        points.sort(Comparator.comparingLong(SeriesPoint::ts));
        return points;
    }

    public LatestView latest() {
        Optional<SoftsensorPrediction> prediction = predictionRepository.findFirstByOrderByTsDesc();
        Optional<LabResult> lab = labResultRepository.findFirstByOrderBySampleTsDesc();
        MapeSummary mape = currentMape();
        return new LatestView(
                prediction.map(this::toPredictionView).orElse(null),
                lab.map(LabView::of).orElse(null),
                lab.map(LabResult::getErrorPct).map(v -> round(v, 3)).orElse(null),
                mape.mapePct() == null ? null : round(mape.mapePct(), 3),
                mape.samples(),
                mape.thresholdPct(),
                mape.retrainRecommended());
    }

    public List<LabView> labResults(int limit) {
        return labResultRepository.findAllByOrderBySampleTsDesc(Limit.of(limit)).stream().map(LabView::of).toList();
    }

    private PredictionView toPredictionView(SoftsensorPrediction p) {
        JsonNode shap = p.getShapJson() == null ? null : jsonMapper.readTree(p.getShapJson());
        return new PredictionView(p.getTs().toEpochMilli(), p.getSimClockH(), p.getUnit(), p.getTarget(), p.getValue(), p.getCiLo(),
                p.getCiHi(), p.getModelVersion(), shap);
    }

    private Optional<SoftsensorPrediction> closest(List<SoftsensorPrediction> predictions, Instant ts) {
        long toleranceMs = properties.labMatchTolerance().toMillis();
        return predictions.stream()
                .filter(p -> Math.abs(Duration.between(p.getTs(), ts).toMillis()) <= toleranceMs)
                .min(Comparator.comparingLong(p -> Math.abs(Duration.between(p.getTs(), ts).toMillis())));
    }

    static double round(double value, int scale) {
        double factor = Math.pow(10, scale);
        return Math.round(value * factor) / factor;
    }

    public record MapeSummary(Double mapePct, int samples, double thresholdPct, boolean retrainRecommended) {
    }

    public record SeriesPoint(long ts, Double value, Double ciLo, Double ciHi, Double labValue) {
    }

    public record PredictionView(long ts, Double simClockH, String unit, String target, double value, Double ciLo, Double ciHi,
                                 String modelVersion, JsonNode shap) {
    }

    public record LabView(String sampleId, long sampleTs, Double simClockH, double t95, Double predictedT95, Long predictionTs,
                          Double errorPct) {

        static LabView of(LabResult lab) {
            return new LabView(lab.getSampleId(), lab.getSampleTs().toEpochMilli(), lab.getSimClockH(), lab.getT95(),
                    lab.getPredictedT95(), lab.getPredictionTs() == null ? null : lab.getPredictionTs().toEpochMilli(),
                    lab.getErrorPct() == null ? null : round(lab.getErrorPct(), 3));
        }
    }

    public record LatestView(PredictionView prediction, LabView lab, Double errorPct, Double mapePct, int mapeSamples,
                             double mapeThresholdPct, boolean retrainRecommended) {
    }
}
