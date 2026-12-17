package com.plantax.gateway.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

    private final AtomicLong clock = new AtomicLong(1_000_000_000L);
    private final RateLimiter limiter = new RateLimiter(3, 2, clock::get);

    @Test
    void allowsBurstUpToCapacityThenRejects() {
        assertThat(limiter.tryAcquire("user:op1").allowed()).isTrue();
        assertThat(limiter.tryAcquire("user:op1").allowed()).isTrue();
        assertThat(limiter.tryAcquire("user:op1").allowed()).isTrue();
        RateLimiter.Decision rejected = limiter.tryAcquire("user:op1");
        assertThat(rejected.allowed()).isFalse();
        assertThat(rejected.retryAfterSeconds()).isEqualTo(1);
    }

    @Test
    void refillsOverTime() {
        for (int i = 0; i < 3; i++) {
            limiter.tryAcquire("user:mt1");
        }
        assertThat(limiter.tryAcquire("user:mt1").allowed()).isFalse();
        clock.addAndGet(500_000_000L);
        assertThat(limiter.tryAcquire("user:mt1").allowed()).isTrue();
        assertThat(limiter.tryAcquire("user:mt1").allowed()).isFalse();
    }

    @Test
    void keepsSeparateBucketsPerClient() {
        for (int i = 0; i < 3; i++) {
            limiter.tryAcquire("user:op1");
        }
        assertThat(limiter.tryAcquire("user:op1").allowed()).isFalse();
        assertThat(limiter.tryAcquire("user:sm1").allowed()).isTrue();
        assertThat(limiter.trackedKeys()).isEqualTo(2);
    }
}
