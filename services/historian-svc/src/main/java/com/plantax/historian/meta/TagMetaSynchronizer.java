package com.plantax.historian.meta;

import com.plantax.historian.config.HistorianProperties;
import com.plantax.historian.store.TagMeta;
import com.plantax.historian.store.TagMetaRepository;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

@Component
public class TagMetaSynchronizer {

    private static final Logger log = LoggerFactory.getLogger(TagMetaSynchronizer.class);

    private final TagMetaRepository repository;
    private final RestClient restClient;
    private final AtomicBoolean synced = new AtomicBoolean(false);

    public TagMetaSynchronizer(TagMetaRepository repository, HistorianProperties properties, RestClient.Builder builder) {
        this.repository = repository;
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build());
        requestFactory.setReadTimeout(Duration.ofSeconds(5));
        this.restClient = builder.clone().baseUrl(properties.simUrl()).requestFactory(requestFactory).build();
    }

    @EventListener(ApplicationReadyEvent.class)
    public void seedFallback() {
        repository.insertMissing(StaticTagCatalog.TAGS);
    }

    @Scheduled(initialDelay = 2_000, fixedDelay = 15_000)
    public void syncFromSimulator() {
        if (synced.get()) {
            return;
        }
        try {
            JsonNode body = restClient.get().uri("/api/sim/tags").retrieve().body(JsonNode.class);
            List<TagMeta> metas = toMetas(body);
            if (metas.isEmpty()) {
                return;
            }
            repository.upsertAll(metas);
            synced.set(true);
            log.info("Synchronized {} tag definitions from process-sim", metas.size());
        } catch (RuntimeException e) {
            log.info("process-sim tag catalogue not available yet ({}); keeping static fallback", e.getMessage());
        }
    }

    public void registerUnits(Map<String, String> units) {
        if (units.isEmpty()) {
            return;
        }
        List<TagMeta> metas = new ArrayList<>();
        units.forEach((tag, unit) -> metas.add(new TagMeta(tag, unit, StaticTagCatalog.equipmentOf(tag), null, null, null)));
        repository.insertMissing(metas);
    }

    public boolean isSynced() {
        return synced.get();
    }

    static List<TagMeta> toMetas(JsonNode body) {
        List<TagMeta> metas = new ArrayList<>();
        if (body == null || !body.isArray()) {
            return metas;
        }
        for (JsonNode node : body) {
            String name = node.path("name").asString(null);
            if (name == null || name.isBlank()) {
                continue;
            }
            String equipment = node.path("equipment").asString(StaticTagCatalog.equipmentOf(name));
            metas.add(new TagMeta(name, node.path("unit").asString(null), equipment, node.path("description").asString(null),
                    node.path("lo").isNumber() ? node.path("lo").asDouble() : null,
                    node.path("hi").isNumber() ? node.path("hi").asDouble() : null));
        }
        return metas;
    }
}
