package com.plantax.historian.ingest;

import com.plantax.historian.config.Topics;
import com.plantax.historian.live.EventEnvelope;
import com.plantax.historian.live.LiveBroadcaster;
import com.plantax.historian.store.EventRepository;
import com.plantax.historian.store.PlantEventRecord;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class EventListener {

    private static final Logger log = LoggerFactory.getLogger(EventListener.class);

    private final EventRepository repository;
    private final LiveBroadcaster broadcaster;
    private final JsonMapper jsonMapper;

    public EventListener(EventRepository repository, LiveBroadcaster broadcaster, JsonMapper jsonMapper) {
        this.repository = repository;
        this.broadcaster = broadcaster;
        this.jsonMapper = jsonMapper;
    }

    @KafkaListener(id = "historian-events", topics = {Topics.ASSET_ANOMALY, Topics.GAS_ALARM, Topics.PPE_VIOLATION, Topics.SOFTSENSOR, Topics.PLANT_EVENT})
    public void onEvent(ConsumerRecord<String, String> record) {
        EventKind kind = EventKind.forTopic(record.topic()).orElse(null);
        if (kind == null || record.value() == null) {
            return;
        }
        JsonNode payload;
        try {
            payload = jsonMapper.readTree(record.value());
        } catch (RuntimeException e) {
            log.warn("Skipping malformed event on {}@{}: {}", record.topic(), record.offset(), e.getMessage());
            return;
        }
        long ts = payload.path("ts").isNumber() ? payload.path("ts").asLong() : record.timestamp();
        PlantEventRecord event = new PlantEventRecord(kind.name(), ts, payload);
        repository.insert(event, record.topic(), record.key());
        broadcaster.broadcastEvent(new EventEnvelope(kind.name(), ts, payload));
    }
}
