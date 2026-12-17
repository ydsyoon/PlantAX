package com.plantax.production.softsensor;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.concurrent.atomic.AtomicLong;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;

@Component
public class LabPoller {

    private static final Logger log = LoggerFactory.getLogger(LabPoller.class);
    private static final int BACKFILL_LIMIT = 20;

    private final RestClient simRestClient;
    private final SoftsensorService softsensorService;
    private final AtomicLong lastSequence = new AtomicLong(-1);

    public LabPoller(@Qualifier("simRestClient") RestClient simRestClient, SoftsensorService softsensorService) {
        this.simRestClient = simRestClient;
        this.softsensorService = softsensorService;
    }

    @Scheduled(initialDelayString = "${plantax.production.lab-poll-interval-ms:30000}",
            fixedDelayString = "${plantax.production.lab-poll-interval-ms:30000}")
    public void poll() {
        Optional<LabSample> latest;
        try {
            latest = LabSample.from(simRestClient.get().uri("/api/sim/lab/latest").retrieve().body(JsonNode.class));
        } catch (RuntimeException e) {
            log.debug("Lab poll failed: {}", e.getMessage());
            return;
        }
        if (latest.isEmpty()) {
            return;
        }
        LabSample sample = latest.get();
        OptionalLong sequence = sample.sequence();
        long previous = lastSequence.get();
        boolean gap = sequence.isPresent() && (previous < 0 || sequence.getAsLong() > previous + 1);
        if (gap) {
            backfill();
        }
        if (softsensorService.recordLab(sample)) {
            log.info("Stored lab sample {} T95={}", sample.sampleId(), sample.t95());
        }
        sequence.ifPresent(lastSequence::set);
    }

    private void backfill() {
        try {
            JsonNode body = simRestClient.get().uri(uri -> uri.path("/api/sim/lab").queryParam("limit", BACKFILL_LIMIT).build())
                    .retrieve().body(JsonNode.class);
            List<LabSample> samples = new ArrayList<>();
            if (body != null && body.isArray()) {
                body.forEach(node -> LabSample.from(node).ifPresent(samples::add));
            }
            samples.sort(Comparator.comparing(LabSample::sampleTs));
            samples.forEach(softsensorService::recordLab);
        } catch (RuntimeException e) {
            log.debug("Lab backfill failed: {}", e.getMessage());
        }
    }
}
