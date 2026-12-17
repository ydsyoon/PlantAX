package com.plantax.historian.ingest;

import com.plantax.historian.live.LatestValueCache;
import com.plantax.historian.meta.TagMetaSynchronizer;
import com.plantax.historian.rollup.MinuteRollupPublisher;
import com.plantax.historian.store.TagValueRepository;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.List;
import org.springframework.stereotype.Service;

@Service
public class TagIngestService {

    private final TagValueRepository repository;
    private final LatestValueCache cache;
    private final MinuteRollupPublisher rollupPublisher;
    private final TagMetaSynchronizer metaSynchronizer;
    private final Counter storedRows;
    private final Counter historicalRows;

    public TagIngestService(TagValueRepository repository, LatestValueCache cache, MinuteRollupPublisher rollupPublisher,
                            TagMetaSynchronizer metaSynchronizer, MeterRegistry meterRegistry) {
        this.repository = repository;
        this.cache = cache;
        this.rollupPublisher = rollupPublisher;
        this.metaSynchronizer = metaSynchronizer;
        this.storedRows = Counter.builder("plantax.historian.rows.stored").register(meterRegistry);
        this.historicalRows = Counter.builder("plantax.historian.rows.historical").register(meterRegistry);
    }

    public void ingest(List<TagSample> live, List<TagSample> historical) {
        if (live.isEmpty() && historical.isEmpty()) {
            return;
        }
        List<TagSample> all = new java.util.ArrayList<>(live.size() + historical.size());
        all.addAll(historical);
        all.addAll(live);
        storedRows.increment(repository.insert(all));
        historicalRows.increment(historical.size());
        cache.update(all);
        rollupPublisher.accept(all);
    }

    public void registerUnits(java.util.Map<String, String> units) {
        metaSynchronizer.registerUnits(units);
    }

    public void updateSimClock(Double simClockH, long ts) {
        cache.updateSimClock(simClockH, ts);
    }
}
