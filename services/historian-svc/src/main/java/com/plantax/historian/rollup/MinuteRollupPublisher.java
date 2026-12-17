package com.plantax.historian.rollup;

import com.plantax.historian.config.HistorianProperties;
import com.plantax.historian.config.Topics;
import com.plantax.historian.ingest.TagSample;
import com.plantax.historian.store.TagMinuteAggregate;
import com.plantax.historian.store.TagValueRepository;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
public class MinuteRollupPublisher {

    private static final Logger log = LoggerFactory.getLogger(MinuteRollupPublisher.class);

    private final MinuteRollup rollup;
    private final KafkaTemplate<String, String> kafkaTemplate;
    private final TagValueRepository tagValueRepository;
    private final JsonMapper jsonMapper;
    private final Clock clock;

    public MinuteRollupPublisher(HistorianProperties properties, KafkaTemplate<String, String> kafkaTemplate,
                                 TagValueRepository tagValueRepository, JsonMapper jsonMapper) {
        this.rollup = new MinuteRollup(properties.rollupGrace().toMillis(), properties.lateBucketQuietPeriod().toMillis());
        this.kafkaTemplate = kafkaTemplate;
        this.tagValueRepository = tagValueRepository;
        this.jsonMapper = jsonMapper;
        this.clock = Clock.systemUTC();
    }

    public void accept(Collection<TagSample> samples) {
        rollup.accept(samples, clock.millis());
    }

    @Scheduled(fixedRate = 1000, initialDelay = 1000)
    public void publishClosedBuckets() {
        long now = clock.millis();
        rollup.closeDueBuckets(now).forEach(this::send);
        for (Long bucket : rollup.drainQuietLateBuckets(now)) {
            try {
                List<TagMinuteAggregate> recomputed = tagValueRepository.minuteAggregates(Instant.ofEpochMilli(bucket));
                recomputed.forEach(this::send);
                log.debug("Republished {} late 1m aggregates for bucket {}", recomputed.size(), Instant.ofEpochMilli(bucket));
            } catch (RuntimeException e) {
                log.warn("Failed to recompute late bucket {}: {}", Instant.ofEpochMilli(bucket), e.getMessage());
            }
        }
    }

    private void send(TagMinuteAggregate aggregate) {
        kafkaTemplate.send(Topics.TAG_1M, aggregate.tag(), jsonMapper.writeValueAsString(aggregate));
    }
}
