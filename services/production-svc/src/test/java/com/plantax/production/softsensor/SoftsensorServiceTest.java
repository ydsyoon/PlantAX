package com.plantax.production.softsensor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.plantax.common.event.PlantEvent;
import com.plantax.production.config.ProductionProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Limit;
import tools.jackson.databind.json.JsonMapper;

class SoftsensorServiceTest {

    private static final Instant NOW = Instant.parse("2026-12-17T03:00:00Z");

    private final SoftsensorPredictionRepository predictions = mock(SoftsensorPredictionRepository.class);
    private final LabResultRepository labs = mock(LabResultRepository.class);
    private final PlantEventPublisher publisher = mock(PlantEventPublisher.class);
    private final List<LabResult> matchedLabs = new ArrayList<>();
    private SoftsensorService service;

    @BeforeEach
    void setUp() {
        ProductionProperties properties = new ProductionProperties("http://sim", ZoneId.of("Asia/Seoul"), 2.0, 3.0, 6, 3,
                Duration.ofMinutes(30), Duration.ofMinutes(2), false, false, 30, Duration.ofDays(90), Duration.ofDays(30));
        service = new SoftsensorService(predictions, labs, publisher, properties, JsonMapper.builder().build(),
                Clock.fixed(NOW, ZoneOffset.UTC));
        when(labs.existsById(any())).thenReturn(false);
        when(labs.save(any())).thenAnswer(invocation -> {
            LabResult saved = invocation.getArgument(0);
            if (saved.isMatched()) {
                matchedLabs.addFirst(saved);
            }
            return saved;
        });
        when(labs.findByErrorPctIsNotNullOrderBySampleTsDesc(any(Limit.class))).thenAnswer(invocation -> List.copyOf(matchedLabs));
        when(predictions.findFirstByOrderByTsDesc()).thenReturn(Optional.of(prediction(NOW, 170)));
    }

    @Test
    void matchesNearestPredictionWithinTolerance() {
        Instant sampleTs = NOW.minusSeconds(600);
        when(predictions.findFirstByTsLessThanEqualOrderByTsDesc(sampleTs)).thenReturn(Optional.of(prediction(sampleTs.minusSeconds(40), 169)));
        when(predictions.findFirstByTsGreaterThanEqualOrderByTsAsc(sampleTs)).thenReturn(Optional.of(prediction(sampleTs.plusSeconds(5), 170)));

        service.recordLab(new LabSample("LAB-000001", sampleTs, 4.0, 168.0));

        ArgumentCaptor<LabResult> saved = ArgumentCaptor.forClass(LabResult.class);
        verify(labs).save(saved.capture());
        assertThat(saved.getValue().getPredictedT95()).isEqualTo(170.0);
        assertThat(saved.getValue().getErrorPct()).isCloseTo(1.1905, org.assertj.core.api.Assertions.within(1e-3));
    }

    @Test
    void leavesLabUnmatchedWhenNoPredictionIsClose() {
        Instant sampleTs = NOW.minusSeconds(600);
        when(predictions.findFirstByTsLessThanEqualOrderByTsDesc(sampleTs)).thenReturn(Optional.of(prediction(sampleTs.minusSeconds(600), 169)));
        when(predictions.findFirstByTsGreaterThanEqualOrderByTsAsc(sampleTs)).thenReturn(Optional.empty());

        service.recordLab(new LabSample("LAB-000002", sampleTs, 4.0, 168.0));

        ArgumentCaptor<LabResult> saved = ArgumentCaptor.forClass(LabResult.class);
        verify(labs).save(saved.capture());
        assertThat(saved.getValue().isMatched()).isFalse();
        verify(publisher, never()).publish(any());
    }

    @Test
    void publishesRetrainEventOnceWhenMapeExceedsThreshold() {
        for (int i = 1; i <= 4; i++) {
            Instant sampleTs = NOW.minusSeconds(3600L * i);
            when(predictions.findFirstByTsLessThanEqualOrderByTsDesc(sampleTs)).thenReturn(Optional.of(prediction(sampleTs, 175)));
            when(predictions.findFirstByTsGreaterThanEqualOrderByTsAsc(sampleTs)).thenReturn(Optional.empty());
            service.recordLab(new LabSample("LAB-00001" + i, sampleTs, 4.0 * i, 168.0));
        }

        ArgumentCaptor<PlantEvent> event = ArgumentCaptor.forClass(PlantEvent.class);
        verify(publisher, times(1)).publish(event.capture());
        assertThat(event.getValue().type()).isEqualTo("SOFTSENSOR_RETRAIN");
        assertThat(event.getValue().source()).isEqualTo("production-svc");
        assertThat(event.getValue().payload()).containsEntry("samples", 3).containsEntry("thresholdPct", 3.0);
        assertThat((Double) event.getValue().payload().get("mapePct")).isGreaterThan(3.0);
        assertThat(service.currentMape().retrainRecommended()).isTrue();
    }

    @Test
    void ignoresDuplicateSamples() {
        when(labs.existsById("LAB-000009")).thenReturn(true);

        boolean stored = service.recordLab(new LabSample("LAB-000009", NOW, 1.0, 168.0));

        assertThat(stored).isFalse();
        verify(labs, never()).save(any());
    }

    private static SoftsensorPrediction prediction(Instant ts, double value) {
        return new SoftsensorPrediction(ts, 1.0, "CDU-1", "NAPHTHA_T95", value, value - 1, value + 1, "softsensor-t95@2", null, ts);
    }
}
