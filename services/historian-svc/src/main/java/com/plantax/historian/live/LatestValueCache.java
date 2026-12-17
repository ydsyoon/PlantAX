package com.plantax.historian.live;

import com.plantax.historian.ingest.TagSample;
import java.util.Collection;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.stereotype.Component;

@Component
public class LatestValueCache {

    private final ConcurrentHashMap<String, TagSample> latest = new ConcurrentHashMap<>();
    private volatile Double simClockH;
    private volatile long simClockTs;

    public void update(Collection<TagSample> samples) {
        samples.forEach(sample -> latest.merge(sample.tag(), sample, (current, candidate) -> candidate.ts() >= current.ts() ? candidate : current));
    }

    public void updateSimClock(Double clockH, long ts) {
        if (clockH != null && ts >= simClockTs) {
            simClockH = clockH;
            simClockTs = ts;
        }
    }

    public TagSnapshot snapshot() {
        Map<String, Double> values = new TreeMap<>();
        long maxTs = 0;
        for (TagSample sample : latest.values()) {
            values.put(sample.tag(), sample.value());
            maxTs = Math.max(maxTs, sample.ts());
        }
        return new TagSnapshot(maxTs == 0 ? System.currentTimeMillis() : maxTs, simClockH, values);
    }

    public boolean isEmpty() {
        return latest.isEmpty();
    }
}
