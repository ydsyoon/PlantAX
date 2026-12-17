package com.plantax.historian.rollup;

import com.plantax.historian.ingest.TagSample;
import com.plantax.historian.store.TagMinuteAggregate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;

public class MinuteRollup {

    public static final long MINUTE_MS = 60_000L;

    private final long graceMs;
    private final long lateQuietMs;
    private final Map<Long, Map<String, Accumulator>> openBuckets = new TreeMap<>();
    private final Map<Long, Long> lateBuckets = new ConcurrentHashMap<>();

    public MinuteRollup(long graceMs, long lateQuietMs) {
        this.graceMs = graceMs;
        this.lateQuietMs = lateQuietMs;
    }

    public static long bucketOf(long ts) {
        return Math.floorDiv(ts, MINUTE_MS) * MINUTE_MS;
    }

    public synchronized void accept(Collection<TagSample> samples, long nowMs) {
        for (TagSample sample : samples) {
            long bucket = bucketOf(sample.ts());
            if (isClosed(bucket, nowMs)) {
                lateBuckets.put(bucket, nowMs);
                continue;
            }
            openBuckets.computeIfAbsent(bucket, b -> new TreeMap<>())
                    .computeIfAbsent(sample.tag(), t -> new Accumulator())
                    .add(sample.value());
        }
    }

    public synchronized List<TagMinuteAggregate> closeDueBuckets(long nowMs) {
        List<TagMinuteAggregate> closed = new ArrayList<>();
        Iterator<Map.Entry<Long, Map<String, Accumulator>>> iterator = openBuckets.entrySet().iterator();
        while (iterator.hasNext()) {
            Map.Entry<Long, Map<String, Accumulator>> entry = iterator.next();
            long bucket = entry.getKey();
            if (!isClosed(bucket, nowMs)) {
                break;
            }
            entry.getValue().forEach((tag, acc) -> closed.add(acc.toAggregate(tag, bucket)));
            iterator.remove();
        }
        return closed;
    }

    public List<Long> drainQuietLateBuckets(long nowMs) {
        List<Long> due = new ArrayList<>();
        lateBuckets.forEach((bucket, lastTouched) -> {
            if (nowMs - lastTouched >= lateQuietMs && lateBuckets.remove(bucket, lastTouched)) {
                due.add(bucket);
            }
        });
        due.sort(Long::compare);
        return due;
    }

    public synchronized int openBucketCount() {
        return openBuckets.size();
    }

    private boolean isClosed(long bucket, long nowMs) {
        return bucket + MINUTE_MS + graceMs <= nowMs;
    }

    static final class Accumulator {
        private double sum;
        private double min = Double.POSITIVE_INFINITY;
        private double max = Double.NEGATIVE_INFINITY;
        private long count;

        void add(double value) {
            sum += value;
            min = Math.min(min, value);
            max = Math.max(max, value);
            count++;
        }

        TagMinuteAggregate toAggregate(String tag, long bucket) {
            return new TagMinuteAggregate(tag, bucket, sum / count, min, max, count);
        }
    }
}
