package com.plantax.she.support;

import com.plantax.common.event.PlantEvent;
import jakarta.annotation.PreDestroy;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.json.JsonMapper;

@Component
public class PlantEventPublisher {

    public static final String SOURCE = "she-svc";

    private static final Logger log = LoggerFactory.getLogger(PlantEventPublisher.class);

    private final KafkaTemplate<String, String> kafka;
    private final JsonMapper json;
    private final ExecutorService sender = Executors.newSingleThreadExecutor(Thread.ofPlatform().name("plant-event-sender").daemon().factory());

    public PlantEventPublisher(KafkaTemplate<String, String> kafka, JsonMapper json) {
        this.kafka = kafka;
        this.json = json;
    }

    public PlantEvent publish(String type, String equipmentId, String refId, String message, Map<String, Object> payload) {
        PlantEvent event = PlantEvent.of(type, SOURCE, equipmentId, refId, message, payload);
        send(PlantEvent.TOPIC, SOURCE, json.writeValueAsString(event));
        return event;
    }

    public void sendJson(String topic, String key, Object value) {
        send(topic, key, json.writeValueAsString(value));
    }

    private void send(String topic, String key, String body) {
        Runnable dispatch = () -> sender.execute(() -> deliver(topic, key, body));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    dispatch.run();
                }
            });
        } else {
            dispatch.run();
        }
    }

    private void deliver(String topic, String key, String body) {
        try {
            kafka.send(topic, key, body).whenComplete((result, failure) -> {
                if (failure != null) {
                    log.warn("Kafka publish to {} failed: {}", topic, failure.getMessage());
                }
            });
        } catch (RuntimeException failure) {
            log.warn("Kafka publish to {} failed: {}", topic, failure.getMessage());
        }
    }

    @PreDestroy
    void shutdown() {
        sender.shutdown();
    }
}
