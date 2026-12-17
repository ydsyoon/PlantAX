package com.plantax.she.gas;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class GasPayloadParserTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final Instant NOW = Instant.parse("2026-12-17T00:00:00Z");

    @Test
    void numericValueWithTopicKey() {
        GasPayloadParser.Reading reading = GasPayloadParser.parse("plantax/gas/GD-101/H2S",
                "{\"value\":250,\"timestamp\":1765000000000,\"tagName\":\"GD-101.H2S\"}", JSON, NOW).orElseThrow();

        assertThat(reading.detectorId()).isEqualTo("GD-101");
        assertThat(reading.gas()).isEqualTo(Gas.H2S);
        assertThat(reading.value()).isEqualTo(25.0);
        assertThat(reading.ts()).isEqualTo(Instant.ofEpochMilli(1765000000000L));
    }

    @Test
    void arrayValueFallsBackToTagNameWhenKeyIsMissing() {
        GasPayloadParser.Reading reading = GasPayloadParser.parse(null,
                "{\"value\":[{\"value\":209}],\"tagName\":\"GD-102.O2\"}", JSON, NOW).orElseThrow();

        assertThat(reading.detectorId()).isEqualTo("GD-102");
        assertThat(reading.gas()).isEqualTo(Gas.O2);
        assertThat(reading.value()).isEqualTo(20.9);
        assertThat(reading.ts()).isEqualTo(NOW);
    }

    @Test
    void unexpectedKeyFallsBackToTagName() {
        assertThat(GasPayloadParser.parse("some/other/topic", "{\"value\":3,\"tagName\":\"GD-101.LEL\"}", JSON, NOW))
                .hasValueSatisfying(reading -> {
                    assertThat(reading.gas()).isEqualTo(Gas.LEL);
                    assertThat(reading.value()).isEqualTo(0.3);
                });
    }

    @Test
    void stringAndBareArrayValues() {
        assertThat(GasPayloadParser.parse("plantax/gas/GD-101/lel", "{\"value\":\"120\"}", JSON, NOW).orElseThrow().value()).isEqualTo(12.0);
        assertThat(GasPayloadParser.parse("plantax/gas/GD-101/H2S", "[{\"value\":40}]", JSON, NOW).orElseThrow().value()).isEqualTo(4.0);
    }

    @Test
    void rejectsUnusablePayloads() {
        assertThat(GasPayloadParser.parse("plantax/gas/GD-101/H2S", "not json", JSON, NOW)).isEmpty();
        assertThat(GasPayloadParser.parse("plantax/gas/GD-101/CO", "{\"value\":10}", JSON, NOW)).isEmpty();
        assertThat(GasPayloadParser.parse(null, "{\"value\":10}", JSON, NOW)).isEmpty();
        assertThat(GasPayloadParser.parse("plantax/gas/GD-101/H2S", "{\"value\":[]}", JSON, NOW)).isEmpty();
    }
}
