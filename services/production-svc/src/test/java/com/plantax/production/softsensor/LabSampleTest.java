package com.plantax.production.softsensor;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class LabSampleTest {

    private final JsonMapper mapper = JsonMapper.builder().build();

    @Test
    void parsesEpochMillisAndSequence() {
        LabSample sample = LabSample.from(mapper.readTree("""
                {"sampleId":"LAB-000012","sampleTs":1765000000000,"simClockH":48.0,"t95":171.2}
                """)).orElseThrow();

        assertThat(sample.sampleTs()).isEqualTo(Instant.ofEpochMilli(1765000000000L));
        assertThat(sample.sequence().getAsLong()).isEqualTo(12);
        assertThat(sample.t95()).isEqualTo(171.2);
    }

    @Test
    void parsesIsoTimestamp() {
        LabSample sample = LabSample.from(mapper.readTree("""
                {"sampleId":"LAB-000013","sampleTs":"2026-12-01T09:00:00Z","t95":168.4}
                """)).orElseThrow();

        assertThat(sample.sampleTs()).isEqualTo(Instant.parse("2026-12-01T09:00:00Z"));
        assertThat(sample.simClockH()).isNull();
    }

    @Test
    void rejectsIncompletePayload() {
        assertThat(LabSample.from(mapper.readTree("{\"sampleId\":\"LAB-1\"}"))).isEmpty();
        assertThat(LabSample.from(mapper.readTree("{}"))).isEmpty();
    }
}
