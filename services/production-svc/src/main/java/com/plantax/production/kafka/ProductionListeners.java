package com.plantax.production.kafka;

import com.plantax.production.config.Topics;
import com.plantax.production.domain.ProductionTags;
import com.plantax.production.domain.TagMinute;
import com.plantax.production.softsensor.SoftsensorMessage;
import com.plantax.production.softsensor.SoftsensorService;
import com.plantax.production.store.ProductionResultService;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class ProductionListeners {

    private static final Logger log = LoggerFactory.getLogger(ProductionListeners.class);

    private final ProductionResultService resultService;
    private final SoftsensorService softsensorService;
    private final JsonMapper jsonMapper;

    public ProductionListeners(ProductionResultService resultService, SoftsensorService softsensorService, JsonMapper jsonMapper) {
        this.resultService = resultService;
        this.softsensorService = softsensorService;
        this.jsonMapper = jsonMapper;
    }

    @KafkaListener(id = "production-tag-1m", topics = Topics.TAG_1M, batch = "true")
    public void onTagMinutes(List<ConsumerRecord<String, String>> records) {
        List<TagMinute> minutes = new ArrayList<>();
        for (ConsumerRecord<String, String> record : records) {
            if (record.value() == null || (record.key() != null && !ProductionTags.isRelevant(record.key()))) {
                continue;
            }
            parseMinute(record.value()).filter(m -> ProductionTags.isRelevant(m.tag())).ifPresent(minutes::add);
        }
        resultService.acceptMinutes(minutes);
    }

    @KafkaListener(id = "production-softsensor", topics = Topics.SOFTSENSOR)
    public void onSoftsensor(ConsumerRecord<String, String> record) {
        if (record.value() == null) {
            return;
        }
        try {
            softsensorService.recordPrediction(jsonMapper.readValue(record.value(), SoftsensorMessage.class));
        } catch (JacksonException e) {
            log.warn("Skipping malformed soft-sensor message at offset {}: {}", record.offset(), e.getMessage());
        }
    }

    Optional<TagMinute> parseMinute(String json) {
        try {
            JsonNode node = jsonMapper.readTree(json);
            if (!node.path("tag").isString() || !node.path("bucket").isNumber() || !node.path("avg").isNumber()) {
                return Optional.empty();
            }
            double avg = node.path("avg").asDouble();
            return Optional.of(new TagMinute(node.path("tag").asString(), Instant.ofEpochMilli(node.path("bucket").asLong()),
                    avg, node.path("min").asDouble(avg), node.path("max").asDouble(avg), node.path("count").asLong(0)));
        } catch (JacksonException e) {
            log.warn("Skipping malformed plant.tag.1m message: {}", e.getMessage());
            return Optional.empty();
        }
    }
}
