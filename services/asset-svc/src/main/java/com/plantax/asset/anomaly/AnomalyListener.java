package com.plantax.asset.anomaly;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
public class AnomalyListener {

    public static final String TOPIC = "asset.anomaly";

    private static final Logger log = LoggerFactory.getLogger(AnomalyListener.class);

    private final AnomalyService service;
    private final JsonMapper json;

    public AnomalyListener(AnomalyService service, JsonMapper json) {
        this.service = service;
        this.json = json;
    }

    @KafkaListener(id = "asset-anomaly-listener", topics = TOPIC)
    public void onMessage(String payload) {
        AnomalyMessage message;
        try {
            message = json.readValue(payload, AnomalyMessage.class);
        } catch (JacksonException malformed) {
            log.warn("Skipping malformed asset.anomaly payload: {}", malformed.getOriginalMessage());
            return;
        }
        service.ingest(message);
    }
}
