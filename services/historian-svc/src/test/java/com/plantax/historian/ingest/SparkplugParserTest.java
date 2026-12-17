package com.plantax.historian.ingest;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class SparkplugParserTest {

    private final SparkplugParser parser = new SparkplugParser(JsonMapper.builder().build());

    @Test
    void parsesDdataMetricsIntoSamples() {
        String json = """
                {"timestamp":1765000000000,"seq":17,"site":"ULSAN","edge":"edge-01","device":"CDU","simClockH":12.5,
                 "metrics":[
                   {"name":"P-101.VIB","timestamp":1765000000000,"dataType":"Double","value":2.03,"quality":"GOOD"},
                   {"name":"C-101.TOP_TEMP","dataType":"Double","value":121.4,"quality":"UNCERTAIN"},
                   {"name":"H-101.O2","timestamp":1765000000500,"dataType":"Double","value":"4.01","quality":"BAD"}
                 ]}
                """;

        SparkplugMessage message = parser.parse("spBv1.0/ULSAN/DDATA/edge-01/CDU", json);

        assertThat(message.type()).isEqualTo(SparkplugMessage.Type.DDATA);
        assertThat(message.edgeNode()).isEqualTo("edge-01");
        assertThat(message.device()).isEqualTo("CDU");
        assertThat(message.simClockH()).isEqualTo(12.5);
        assertThat(message.historical()).isFalse();
        assertThat(message.samples()).containsExactly(
                new TagSample("P-101.VIB", 1765000000000L, 2.03, Quality.GOOD),
                new TagSample("C-101.TOP_TEMP", 1765000000000L, 121.4, Quality.UNCERTAIN),
                new TagSample("H-101.O2", 1765000000500L, 4.01, Quality.BAD));
    }

    @Test
    void marksStoreAndForwardReplayAsHistorical() {
        String json = """
                {"timestamp":1765000000000,"seq":3,"historical":true,
                 "metrics":[{"name":"P-101.FLOW","timestamp":1764999990000,"value":451.2}]}
                """;

        SparkplugMessage message = parser.parse("spBv1.0/ULSAN/DDATA/edge-01/CDU", json);

        assertThat(message.historical()).isTrue();
        assertThat(message.samples()).singleElement().satisfies(sample -> {
            assertThat(sample.ts()).isEqualTo(1764999990000L);
            assertThat(sample.value()).isEqualTo(451.2);
        });
    }

    @Test
    void extractsUnitsFromDbirthProperties() {
        String json = """
                {"timestamp":1765000000000,"seq":0,
                 "metrics":[
                   {"name":"C-101.FEED_FLOW","value":450.1,"properties":{"unit":"t/h"}},
                   {"name":"P-101.VIB","value":2.0,"properties":{"unit":{"type":"String","value":"mm/s"}}}
                 ]}
                """;

        SparkplugMessage message = parser.parse("spBv1.0/ULSAN/DBIRTH/edge-01/CDU", json);

        assertThat(message.type()).isEqualTo(SparkplugMessage.Type.DBIRTH);
        assertThat(message.carriesTagData()).isTrue();
        assertThat(message.units()).containsEntry("C-101.FEED_FLOW", "t/h").containsEntry("P-101.VIB", "mm/s");
        assertThat(message.samples()).hasSize(2);
    }

    @Test
    void nodeBirthAndDeathCarryNoTagData() {
        String birth = """
                {"timestamp":1765000000000,"seq":0,"metrics":[{"name":"bdSeq","value":4},{"name":"Node Control/Rebirth","value":false}]}
                """;
        String death = """
                {"timestamp":1765000000000,"metrics":[{"name":"bdSeq","value":4}]}
                """;

        SparkplugMessage nbirth = parser.parse("spBv1.0/ULSAN/NBIRTH/edge-01", birth);
        SparkplugMessage ndeath = parser.parse("spBv1.0/ULSAN/NDEATH/edge-01", death);

        assertThat(nbirth.type()).isEqualTo(SparkplugMessage.Type.NBIRTH);
        assertThat(nbirth.carriesTagData()).isFalse();
        assertThat(nbirth.samples()).isEmpty();
        assertThat(ndeath.type()).isEqualTo(SparkplugMessage.Type.NDEATH);
        assertThat(ndeath.edgeNode()).isEqualTo("edge-01");
    }

    @Test
    void fallsBackToPayloadWhenKeyIsMissing() {
        String json = """
                {"timestamp":1765000000000,"edge":"edge-01","device":"CDU","metrics":[{"name":"P-101.VIB","value":2.1}]}
                """;

        SparkplugMessage message = parser.parse(null, json);

        assertThat(message.type()).isEqualTo(SparkplugMessage.Type.DDATA);
        assertThat(message.edgeNode()).isEqualTo("edge-01");
        assertThat(message.samples()).singleElement().extracting(TagSample::ts).isEqualTo(1765000000000L);
    }

    @Test
    void skipsNonNumericMetricValues() {
        String json = """
                {"timestamp":1765000000000,"metrics":[{"name":"P-101.MODE","value":"AUTO"},{"name":"P-101.RUN","value":true}]}
                """;

        SparkplugMessage message = parser.parse("spBv1.0/ULSAN/DDATA/edge-01/CDU", json);

        assertThat(message.samples()).singleElement().satisfies(sample -> {
            assertThat(sample.tag()).isEqualTo("P-101.RUN");
            assertThat(sample.value()).isEqualTo(1.0);
        });
    }
}
