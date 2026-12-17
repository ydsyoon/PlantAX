package com.plantax.historian.api;

import com.plantax.common.web.ApiException;
import com.plantax.historian.config.HistorianProperties;
import com.plantax.historian.ingest.EventKind;
import com.plantax.historian.live.EventEnvelope;
import com.plantax.historian.live.LatestValueCache;
import com.plantax.historian.live.TagSnapshot;
import com.plantax.historian.store.EventRepository;
import com.plantax.historian.store.SeriesBucket;
import com.plantax.historian.store.SeriesStats;
import com.plantax.historian.store.TagMeta;
import com.plantax.historian.store.TagMetaRepository;
import com.plantax.historian.store.TagValueRepository;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/historian")
@Tag(name = "historian")
public class HistorianController {

    private static final int MAX_TAGS = 50;
    private static final int MAX_EVENTS = 1000;
    private static final Duration DEFAULT_SERIES_WINDOW = Duration.ofMinutes(15);
    private static final Duration DEFAULT_STATS_WINDOW = Duration.ofHours(1);

    private final TagMetaRepository tagMetaRepository;
    private final TagValueRepository tagValueRepository;
    private final EventRepository eventRepository;
    private final LatestValueCache latestValueCache;
    private final HistorianProperties properties;

    public HistorianController(TagMetaRepository tagMetaRepository, TagValueRepository tagValueRepository,
                               EventRepository eventRepository, LatestValueCache latestValueCache, HistorianProperties properties) {
        this.tagMetaRepository = tagMetaRepository;
        this.tagValueRepository = tagValueRepository;
        this.eventRepository = eventRepository;
        this.latestValueCache = latestValueCache;
        this.properties = properties;
    }

    @GetMapping("/tags")
    @Operation(summary = "Tag dictionary")
    public List<TagMeta> tags() {
        return tagMetaRepository.findAll();
    }

    @GetMapping("/tags/latest")
    @Operation(summary = "Latest value of every tag including gas detectors")
    public TagSnapshot latest() {
        return latestValueCache.snapshot();
    }

    @GetMapping("/series")
    @Operation(summary = "Time series per tag as [[ts, value], ...]")
    public Map<String, List<List<Number>>> series(@RequestParam String tags,
                                                  @RequestParam(required = false) Long from,
                                                  @RequestParam(required = false) Long to,
                                                  @RequestParam(defaultValue = "raw") String bucket) {
        List<String> tagList = Arrays.stream(tags.split(",")).map(String::trim).filter(t -> !t.isEmpty()).distinct().toList();
        if (tagList.isEmpty() || tagList.size() > MAX_TAGS) {
            throw ApiException.badRequest("INVALID_TAGS", "tags must list between 1 and " + MAX_TAGS + " tag ids");
        }
        SeriesBucket seriesBucket = SeriesBucket.fromCode(bucket)
                .orElseThrow(() -> ApiException.badRequest("INVALID_BUCKET", "bucket must be one of raw, 10s, 1m, 1h"));
        TimeRange range = TimeRange.of(from, to, DEFAULT_SERIES_WINDOW);
        return tagValueRepository.series(tagList, range.from(), range.to(), seriesBucket, properties.seriesMaxPointsPerTag());
    }

    @GetMapping("/stats")
    @Operation(summary = "Row count, tag count and gaps over 5 s for recovery verification")
    public SeriesStats stats(@RequestParam(required = false) Long from, @RequestParam(required = false) Long to) {
        TimeRange range = TimeRange.of(from, to, DEFAULT_STATS_WINDOW);
        return tagValueRepository.stats(range.from(), range.to());
    }

    @GetMapping("/events")
    @Operation(summary = "Recent event envelopes, newest first")
    public List<EventEnvelope> events(@RequestParam(defaultValue = "100") int limit, @RequestParam(required = false) String kind) {
        String kindFilter = null;
        if (kind != null && !kind.isBlank()) {
            try {
                kindFilter = EventKind.valueOf(kind.trim().toUpperCase(Locale.ROOT)).name();
            } catch (IllegalArgumentException e) {
                throw ApiException.badRequest("INVALID_KIND", "kind must be one of " + Arrays.toString(EventKind.values()));
            }
        }
        int boundedLimit = Math.max(1, Math.min(limit, MAX_EVENTS));
        return eventRepository.latest(boundedLimit, kindFilter).stream()
                .map(e -> new EventEnvelope(e.kind(), e.ts(), e.payload()))
                .toList();
    }

    record TimeRange(Instant from, Instant to) {

        static TimeRange of(Long from, Long to, Duration defaultWindow) {
            Instant end = to == null ? Instant.now() : Instant.ofEpochMilli(to);
            Instant start = from == null ? end.minus(defaultWindow) : Instant.ofEpochMilli(from);
            if (!start.isBefore(end)) {
                throw ApiException.badRequest("INVALID_RANGE", "from must be before to");
            }
            return new TimeRange(start, end);
        }
    }
}
