package com.plantax.she.ppe;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

@Component
public class PpeListener {

    public static final String TOPIC = "she.ppe.violation";

    private static final Logger log = LoggerFactory.getLogger(PpeListener.class);

    private final PpeService service;
    private final JsonMapper json;

    public PpeListener(PpeService service, JsonMapper json) {
        this.service = service;
        this.json = json;
    }

    @KafkaListener(id = "she-ppe-listener", topics = TOPIC)
    public void onMessage(String payload) {
        try {
            service.record(json.readValue(payload, PpeService.PpeMessage.class));
        } catch (JacksonException malformed) {
            log.warn("Skipping malformed she.ppe.violation payload: {}", malformed.getOriginalMessage());
        }
    }
}
