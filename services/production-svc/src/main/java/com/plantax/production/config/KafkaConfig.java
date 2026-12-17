package com.plantax.production.config;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.listener.CommonErrorHandler;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.util.backoff.ExponentialBackOff;

@Configuration
public class KafkaConfig {

    private static final String SEVEN_DAYS_MS = "604800000";

    @Bean
    @ConditionalOnProperty(prefix = "plantax.production", name = "create-topics", havingValue = "true", matchIfMissing = true)
    NewTopic plantEventTopic() {
        return TopicBuilder.name(Topics.PLANT_EVENT).partitions(3).replicas(1).config("retention.ms", SEVEN_DAYS_MS).build();
    }

    @Bean
    CommonErrorHandler kafkaErrorHandler() {
        ExponentialBackOff backOff = new ExponentialBackOff(500L, 2.0);
        backOff.setMaxInterval(10_000L);
        backOff.setMaxElapsedTime(120_000L);
        return new DefaultErrorHandler(backOff);
    }
}
