package com.plantax.historian.rollup;

import static org.assertj.core.api.Assertions.assertThat;

import com.plantax.historian.ingest.TagSample;
import com.plantax.historian.store.TagMinuteAggregate;
import java.util.List;
import org.junit.jupiter.api.Test;

class MinuteRollupTest {

    private static final long BUCKET = 1_765_000_020_000L - (1_765_000_020_000L % 60_000L);

    private final MinuteRollup rollup = new MinuteRollup(5_000, 5_000);

    @Test
    void emitsAggregateOnlyAfterBucketPlusGrace() {
        rollup.accept(List.of(
                TagSample.good("P-101.VIB", BUCKET + 1_000, 2.0),
                TagSample.good("P-101.VIB", BUCKET + 2_000, 4.0),
                TagSample.good("P-101.VIB", BUCKET + 59_000, 3.0)), BUCKET + 59_500);

        assertThat(rollup.closeDueBuckets(BUCKET + 64_000)).isEmpty();

        List<TagMinuteAggregate> closed = rollup.closeDueBuckets(BUCKET + 65_000);
        assertThat(closed).containsExactly(new TagMinuteAggregate("P-101.VIB", BUCKET, 3.0, 2.0, 4.0, 3));
        assertThat(rollup.openBucketCount()).isZero();
    }

    @Test
    void routesSamplesOfClosedBucketsToLateRecompute() {
        rollup.accept(List.of(TagSample.good("C-101.FEED_FLOW", BUCKET + 10_000, 450.0)), BUCKET + 600_000);

        assertThat(rollup.closeDueBuckets(BUCKET + 600_000)).isEmpty();
        assertThat(rollup.drainQuietLateBuckets(BUCKET + 603_000)).isEmpty();
        assertThat(rollup.drainQuietLateBuckets(BUCKET + 605_000)).containsExactly(BUCKET);
        assertThat(rollup.drainQuietLateBuckets(BUCKET + 700_000)).isEmpty();
    }

    @Test
    void keepsBucketsSeparatedPerMinuteAndTag() {
        rollup.accept(List.of(
                TagSample.good("A.X", BUCKET + 1_000, 1.0),
                TagSample.good("B.Y", BUCKET + 1_000, 10.0),
                TagSample.good("A.X", BUCKET + 61_000, 5.0)), BUCKET + 61_000);

        List<TagMinuteAggregate> first = rollup.closeDueBuckets(BUCKET + 66_000);
        assertThat(first).extracting(TagMinuteAggregate::tag).containsExactly("A.X", "B.Y");
        assertThat(rollup.openBucketCount()).isEqualTo(1);
        assertThat(rollup.closeDueBuckets(BUCKET + 126_000)).containsExactly(
                new TagMinuteAggregate("A.X", BUCKET + 60_000, 5.0, 5.0, 5.0, 1));
    }
}
