package com.plantax.gateway.ratelimit;

public final class TokenBucket {

    private final long capacity;
    private final double refillPerNano;
    private double tokens;
    private long lastRefillNanos;
    private volatile long lastAccessNanos;

    public TokenBucket(long capacity, double refillTokensPerSecond, long nowNanos) {
        this.capacity = capacity;
        this.refillPerNano = refillTokensPerSecond / 1_000_000_000d;
        this.tokens = capacity;
        this.lastRefillNanos = nowNanos;
        this.lastAccessNanos = nowNanos;
    }

    public synchronized boolean tryConsume(long nowNanos) {
        refill(nowNanos);
        lastAccessNanos = nowNanos;
        if (tokens >= 1d) {
            tokens -= 1d;
            return true;
        }
        return false;
    }

    public synchronized long remaining() {
        return (long) Math.floor(tokens);
    }

    public long lastAccessNanos() {
        return lastAccessNanos;
    }

    private void refill(long nowNanos) {
        long elapsed = Math.max(0, nowNanos - lastRefillNanos);
        tokens = Math.min(capacity, tokens + elapsed * refillPerNano);
        lastRefillNanos = nowNanos;
    }
}
