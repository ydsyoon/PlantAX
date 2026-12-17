package com.plantax.production.softsensor;

import com.plantax.common.event.PlantEvent;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
public class PlantEventPublisher {

    public static final String SOURCE = "production-svc";

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final JsonMapper jsonMapper;

    public PlantEventPublisher(KafkaTemplate<String, String> kafkaTemplate, JsonMapper jsonMapper) {
        this.kafkaTemplate = kafkaTemplate;
        this.jsonMapper = jsonMapper;
    }

    public void publish(PlantEvent event) {
        kafkaTemplate.send(PlantEvent.TOPIC, event.source(), jsonMapper.writeValueAsString(event));
    }
}
