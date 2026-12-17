package com.plantax.gateway.ratelimit;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

public class RateLimiter {

    private static final long EVICT_EVERY_CALLS = 10_000;
    private static final long IDLE_NANOS = Duration.ofMinutes(10).toNanos();

    private final Map<String, TokenBucket> buckets = new ConcurrentHashMap<>();
    private final AtomicLong calls = new AtomicLong();
    private final long capacity;
    private final double refillTokensPerSecond;
    private final LongSupplier nanoClock;

    public RateLimiter(long capacity, double refillTokensPerSecond, LongSupplier nanoClock) {
        this.capacity = capacity;
        this.refillTokensPerSecond = refillTokensPerSecond;
        this.nanoClock = nanoClock;
    }

    public Decision tryAcquire(String key) {
        long now = nanoClock.getAsLong();
        if (calls.incrementAndGet() % EVICT_EVERY_CALLS == 0) {
            buckets.values().removeIf(bucket -> now - bucket.lastAccessNanos() > IDLE_NANOS);
        }
        TokenBucket bucket = buckets.computeIfAbsent(key, k -> new TokenBucket(capacity, refillTokensPerSecond, now));
        boolean allowed = bucket.tryConsume(now);
        long retryAfterSeconds = allowed ? 0 : Math.max(1, (long) Math.ceil(1d / refillTokensPerSecond));
        return new Decision(allowed, bucket.remaining(), retryAfterSeconds);
    }

    public int trackedKeys() {
        return buckets.size();
    }

    public record Decision(boolean allowed, long remaining, long retryAfterSeconds) {
    }
}
