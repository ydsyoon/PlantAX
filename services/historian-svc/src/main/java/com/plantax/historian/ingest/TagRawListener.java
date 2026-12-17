package com.plantax.historian.ingest;

import com.plantax.historian.config.Topics;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class TagRawListener {

    private static final Logger log = LoggerFactory.getLogger(TagRawListener.class);

    private final SparkplugParser sparkplugParser;
    private final GasPayloadParser gasPayloadParser;
    private final TagIngestService ingestService;
    private final EdgeNodeTracker edgeNodeTracker;

    public TagRawListener(SparkplugParser sparkplugParser, GasPayloadParser gasPayloadParser, TagIngestService ingestService,
                          EdgeNodeTracker edgeNodeTracker) {
        this.sparkplugParser = sparkplugParser;
        this.gasPayloadParser = gasPayloadParser;
        this.ingestService = ingestService;
        this.edgeNodeTracker = edgeNodeTracker;
    }

    @KafkaListener(id = "historian-tag-raw", topics = Topics.TAG_RAW, batch = "true", concurrency = "${plantax.historian.listener-concurrency:3}")
    public void onTagRaw(List<ConsumerRecord<String, String>> records) {
        List<TagSample> live = new ArrayList<>();
        List<TagSample> historical = new ArrayList<>();
        Map<String, String> units = new LinkedHashMap<>();
        for (ConsumerRecord<String, String> record : records) {
            if (record.value() == null) {
                continue;
            }
            SparkplugMessage message;
            try {
                message = sparkplugParser.parse(record.key(), record.value());
            } catch (RuntimeException e) {
                log.warn("Skipping malformed Sparkplug payload at {}-{}@{}: {}", record.topic(), record.partition(), record.offset(), e.getMessage());
                continue;
            }
            edgeNodeTracker.onMessage(message);
            if (!message.carriesTagData()) {
                continue;
            }
            units.putAll(message.units());
            if (message.historical()) {
                historical.addAll(message.samples());
            } else {
                live.addAll(message.samples());
                ingestService.updateSimClock(message.simClockH(), message.timestamp());
            }
        }
        ingestService.registerUnits(units);
        ingestService.ingest(live, historical);
    }

    @KafkaListener(id = "historian-gas-raw", topics = Topics.GAS_RAW, batch = "true")
    public void onGasRaw(List<ConsumerRecord<String, String>> records) {
        long now = System.currentTimeMillis();
        List<TagSample> samples = new ArrayList<>();
        for (ConsumerRecord<String, String> record : records) {
            if (record.value() == null) {
                continue;
            }
            try {
                gasPayloadParser.parse(record.key(), record.value(), now).ifPresentOrElse(samples::add,
                        () -> log.debug("Gas payload without detector/tag at offset {}: key={}", record.offset(), record.key()));
            } catch (RuntimeException e) {
                log.warn("Skipping malformed gas payload at {}-{}@{}: {}", record.topic(), record.partition(), record.offset(), e.getMessage());
            }
        }
        ingestService.ingest(samples, List.of());
    }
}
