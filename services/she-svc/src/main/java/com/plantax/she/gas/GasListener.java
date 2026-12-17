package com.plantax.she.gas;

import java.time.Clock;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

@Component
public class GasListener {

    public static final String TOPIC = "plant.gas.raw";

    private static final Logger log = LoggerFactory.getLogger(GasListener.class);

    private final GasMonitoringService service;
    private final JsonMapper json;
    private final Clock clock;

    public GasListener(GasMonitoringService service, JsonMapper json, Clock clock) {
        this.service = service;
        this.json = json;
        this.clock = clock;
    }

    @KafkaListener(id = "she-gas-listener", topics = TOPIC)
    public void onMessage(ConsumerRecord<String, String> record) {
        GasPayloadParser.parse(record.key(), record.value(), json, clock.instant())
                .ifPresentOrElse(service::onReading,
                        () -> log.debug("Ignoring unparseable gas reading key={} value={}", record.key(), record.value()));
    }
}
