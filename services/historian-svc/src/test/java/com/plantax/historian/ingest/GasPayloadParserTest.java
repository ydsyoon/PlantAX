package com.plantax.historian.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class GasPayloadParserTest {

    private static final long NOW = 1765000009999L;

    private final GasPayloadParser parser = new GasPayloadParser(JsonMapper.builder().build());

    @Test
    void scalesNumericValueAndUsesTopicForTag() {
        TagSample sample = parser.parse("plantax/gas/GD-101/H2S", """
                {"value":250,"timestamp":1765000000000,"tagName":"GD-101.H2S"}
                """, NOW).orElseThrow();

        assertThat(sample).isEqualTo(TagSample.good("GD-101.H2S", 1765000000000L, 25.0));
    }

    @Test
    void acceptsArrayOfValueObjects() {
        TagSample sample = parser.parse("plantax/gas/GD-102/O2", """
                {"value":[{"value":209}],"timestamp":1765000000000}
                """, NOW).orElseThrow();

        assertThat(sample.tag()).isEqualTo("GD-102.O2");
        assertThat(sample.value()).isEqualTo(20.9);
    }

    @Test
    void acceptsTopLevelArrayPayload() {
        TagSample sample = parser.parse("plantax/gas/GD-101/LEL", """
                [{"value":3,"timestamp":1765000000000}]
                """, NOW).orElseThrow();

        assertThat(sample.tag()).isEqualTo("GD-101.LEL");
        assertThat(sample.value()).isEqualTo(0.3);
    }

    @Test
    void fallsBackToTagNameWhenTopicIsNotParseable() {
        TagSample sample = parser.parse("some/other/topic", """
                {"value":12,"tagName":"gd102-lel"}
                """, NOW).orElseThrow();

        assertThat(sample.tag()).isEqualTo("GD-102.LEL");
        assertThat(sample.ts()).isEqualTo(NOW);
        assertThat(sample.value()).isEqualTo(1.2);
    }

    @Test
    void normalizesLowercaseTopicSegments() {
        TagSample sample = parser.parse("plantax/gas/gd101/h2s", """
                {"value":5}
                """, NOW).orElseThrow();

        assertThat(sample.tag()).isEqualTo("GD-101.H2S");
    }

    @Test
    void returnsEmptyWithoutDetectorOrValue() {
        assertThat(parser.parse(null, "{\"value\":5}", NOW)).isEmpty();
        assertThat(parser.parse("plantax/gas/GD-101/H2S", "{\"value\":[]}", NOW)).isEmpty();
        assertThat(parser.parse("plantax/gas/GD-101/H2S", "{\"timestamp\":1}", NOW)).isEmpty();
    }
}
