package com.plantax.historian.live;

import com.plantax.historian.config.WebSocketConfig;
import com.plantax.historian.ingest.TagSample;
import com.plantax.historian.store.TagValueRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
public class LiveBroadcaster {

    private static final Logger log = LoggerFactory.getLogger(LiveBroadcaster.class);
    private static final Duration WARMUP_WINDOW = Duration.ofHours(1);

    private final LatestValueCache cache;
    private final SimpMessagingTemplate messagingTemplate;
    private final TagValueRepository tagValueRepository;

    public LiveBroadcaster(LatestValueCache cache, SimpMessagingTemplate messagingTemplate, TagValueRepository tagValueRepository) {
        this.cache = cache;
        this.messagingTemplate = messagingTemplate;
        this.tagValueRepository = tagValueRepository;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void warmUp() {
        try {
            List<TagSample> recent = tagValueRepository.latestPerTag(Instant.now().minus(WARMUP_WINDOW));
            cache.update(recent);
            log.info("Warmed latest value cache with {} tags", recent.size());
        } catch (RuntimeException e) {
            log.warn("Could not warm latest value cache: {}", e.getMessage());
        }
    }

    @Scheduled(fixedRate = 1000, initialDelay = 1000)
    public void broadcastTags() {
        if (!cache.isEmpty()) {
            messagingTemplate.convertAndSend(WebSocketConfig.TAGS_DESTINATION, cache.snapshot());
        }
    }

    public void broadcastEvent(EventEnvelope envelope) {
        messagingTemplate.convertAndSend(WebSocketConfig.EVENTS_DESTINATION, envelope);
    }
}
