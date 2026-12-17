package com.plantax.historian;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.historian.config.Topics;
import com.plantax.historian.ingest.TagSample;
import com.plantax.historian.store.SeriesBucket;
import com.plantax.historian.store.SeriesStats;
import com.plantax.historian.store.TagValueRepository;
import java.lang.reflect.Type;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.messaging.converter.JacksonJsonMessageConverter;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@Testcontainers
class HistorianIntegrationTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer TIMESCALE = new PostgreSQLContainer(
            DockerImageName.parse("timescale/timescaledb:2.32.3-pg18").asCompatibleSubstituteFor("postgres"))
            .withDatabaseName("historian")
            .withUsername("plantax")
            .withPassword("plantax");

    @Container
    @ServiceConnection
    static final KafkaContainer KAFKA = new KafkaContainer(DockerImageName.parse("apache/kafka-native:4.4.0"));

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("plantax.historian.sim-url", () -> "http://localhost:9");
    }

    @Autowired
    MockMvc mockMvc;

    @Autowired
    KafkaTemplate<String, String> kafkaTemplate;

    @Autowired
    TagValueRepository repository;

    @Autowired
    JdbcClient jdbcClient;

    @LocalServerPort
    int port;

    @Test
    void flywayCreatesTimescaleObjects() {
        List<String> hypertables = jdbcClient.sql("SELECT hypertable_name FROM timescaledb_information.hypertables ORDER BY 1")
                .query(String.class).list();
        assertThat(hypertables).contains("tag_value", "plant_event_log");
        List<String> caggs = jdbcClient.sql("SELECT view_name FROM timescaledb_information.continuous_aggregates")
                .query(String.class).list();
        assertThat(caggs).containsExactly("tag_value_1m");
        List<String> jobs = jdbcClient.sql("SELECT proc_name || ':' || hypertable_name FROM timescaledb_information.jobs WHERE hypertable_name IS NOT NULL ORDER BY 1")
                .query(String.class).list();
        assertThat(jobs).anyMatch(j -> j.startsWith("policy_retention:tag_value"))
                .anyMatch(j -> j.startsWith("policy_compression:tag_value") || j.startsWith("policy_columnstore:tag_value"))
                .anyMatch(j -> j.startsWith("policy_refresh_continuous_aggregate:"))
                .anyMatch(j -> j.startsWith("policy_retention:plant_event_log"));
        Long staticTags = jdbcClient.sql("SELECT count(*) FROM tag_meta WHERE tag LIKE 'GD-%'").query(Long.class).single();
        assertThat(staticTags).isEqualTo(6);
    }

    @Test
    void seriesSupportsAllBucketsAndStatsCountGaps() throws Exception {
        Instant base = Instant.now().minus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS);
        List<TagSample> samples = new ArrayList<>();
        for (int second = 0; second < 180; second++) {
            if (second >= 100 && second < 110) {
                continue;
            }
            samples.add(TagSample.good("TEST.SERIES", base.plusSeconds(second).toEpochMilli(), second % 60));
        }
        repository.insert(samples);
        repository.insert(samples.subList(0, 5));
        Instant to = base.plus(1, ChronoUnit.HOURS);

        Map<String, List<List<Number>>> raw = repository.series(List.of("TEST.SERIES", "TEST.EMPTY"), base, to, SeriesBucket.RAW, 50_000);
        assertThat(raw.get("TEST.SERIES")).hasSize(170);
        assertThat(raw.get("TEST.EMPTY")).isEmpty();
        assertThat(raw.get("TEST.SERIES").getFirst()).containsExactly(base.toEpochMilli(), 0.0);

        Map<String, List<List<Number>>> tenSeconds = repository.series(List.of("TEST.SERIES"), base, to, SeriesBucket.TEN_SECONDS, 50_000);
        assertThat(tenSeconds.get("TEST.SERIES")).hasSize(17);
        assertThat(tenSeconds.get("TEST.SERIES").getFirst().get(1).doubleValue()).isEqualTo(4.5);

        Map<String, List<List<Number>>> minute = repository.series(List.of("TEST.SERIES"), base, to, SeriesBucket.ONE_MINUTE, 50_000);
        assertThat(minute.get("TEST.SERIES")).hasSize(3);
        assertThat(minute.get("TEST.SERIES").getFirst().get(1).doubleValue()).isEqualTo(29.5);

        Map<String, List<List<Number>>> hour = repository.series(List.of("TEST.SERIES"), base, to, SeriesBucket.ONE_HOUR, 50_000);
        assertThat(hour.get("TEST.SERIES")).hasSize(1);

        SeriesStats stats = repository.stats(base, to);
        assertThat(stats.rows()).isEqualTo(170);
        assertThat(stats.tags()).isEqualTo(1);
        assertThat(stats.firstTs()).isEqualTo(base.toEpochMilli());
        assertThat(stats.lastTs()).isEqualTo(base.plusSeconds(179).toEpochMilli());
        assertThat(stats.gapsOver5s()).isEqualTo(1);

        mockMvc.perform(get("/api/historian/series")
                        .param("tags", "TEST.SERIES")
                        .param("from", Long.toString(base.toEpochMilli()))
                        .param("to", Long.toString(to.toEpochMilli()))
                        .param("bucket", "1m"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$['TEST.SERIES']", hasSize(3)));
        mockMvc.perform(get("/api/historian/series").param("tags", "TEST.SERIES").param("bucket", "5m"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_BUCKET"));
        mockMvc.perform(get("/api/historian/stats")
                        .param("from", Long.toString(base.toEpochMilli()))
                        .param("to", Long.toString(to.toEpochMilli())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows").value(170))
                .andExpect(jsonPath("$.gapsOver5s").value(1));
    }

    @Test
    void ingestsSparkplugGasAndEventsFromKafka() throws Exception {
        long now = System.currentTimeMillis();
        long replayTs = now - Duration.ofMinutes(10).toMillis();
        kafkaTemplate.send(Topics.TAG_RAW, "spBv1.0/ULSAN/NBIRTH/edge-01",
                "{\"timestamp\":" + now + ",\"seq\":0,\"metrics\":[{\"name\":\"bdSeq\",\"value\":1}]}");
        kafkaTemplate.send(Topics.TAG_RAW, "spBv1.0/ULSAN/DDATA/edge-01/CDU",
                "{\"timestamp\":" + now + ",\"seq\":1,\"simClockH\":3.25,\"metrics\":[{\"name\":\"P-101.VIB\",\"timestamp\":" + now
                        + ",\"dataType\":\"Double\",\"value\":2.07,\"quality\":\"GOOD\"}]}");
        kafkaTemplate.send(Topics.TAG_RAW, "spBv1.0/ULSAN/DDATA/edge-01/CDU",
                "{\"timestamp\":" + replayTs + ",\"seq\":2,\"historical\":true,\"metrics\":[{\"name\":\"P-101.FLOW\",\"timestamp\":" + replayTs
                        + ",\"value\":450.5,\"quality\":\"GOOD\"}]}");
        kafkaTemplate.send(Topics.GAS_RAW, "plantax/gas/GD-101/H2S", "{\"value\":[{\"value\":125}],\"timestamp\":" + now + "}");
        kafkaTemplate.send(Topics.ASSET_ANOMALY, "P-101",
                "{\"eventId\":\"e-1\",\"ts\":" + now + ",\"equipmentId\":\"P-101\",\"score\":0.82,\"severity\":\"WARNING\"}");

        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> mockMvc.perform(get("/api/historian/tags/latest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.values['P-101.VIB']").value(2.07))
                .andExpect(jsonPath("$.values['GD-101.H2S']").value(12.5))
                .andExpect(jsonPath("$.values['P-101.FLOW']").value(450.5))
                .andExpect(jsonPath("$.simClockH").value(3.25)));

        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> mockMvc.perform(get("/api/historian/events").param("limit", "10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("ANOMALY"))
                .andExpect(jsonPath("$[0].ts").value(now))
                .andExpect(jsonPath("$[0].payload.equipmentId").value("P-101")));

        try (KafkaConsumer<String, String> consumer = minuteConsumer()) {
            consumer.subscribe(List.of(Topics.TAG_1M));
            List<ConsumerRecord<String, String>> received = new ArrayList<>();
            await().atMost(Duration.ofSeconds(40)).until(() -> {
                consumer.poll(Duration.ofMillis(500)).forEach(received::add);
                return received.stream().anyMatch(r -> "P-101.FLOW".equals(r.key()));
            });
            ConsumerRecord<String, String> flow = received.stream().filter(r -> "P-101.FLOW".equals(r.key())).findFirst().orElseThrow();
            long bucket = replayTs - Math.floorMod(replayTs, 60_000L);
            assertThat(flow.value()).isEqualTo("{\"tag\":\"P-101.FLOW\",\"bucket\":" + bucket + ",\"avg\":450.5,\"min\":450.5,\"max\":450.5,\"count\":1}");
        }
    }

    @Test
    void streamsLatestTagsOverStomp() throws Exception {
        long now = System.currentTimeMillis();
        kafkaTemplate.send(Topics.TAG_RAW, "spBv1.0/ULSAN/DDATA/edge-01/CDU",
                "{\"timestamp\":" + now + ",\"seq\":9,\"metrics\":[{\"name\":\"H-101.O2\",\"timestamp\":" + now + ",\"value\":3.9}]}");
        WebSocketStompClient stompClient = new WebSocketStompClient(new StandardWebSocketClient());
        stompClient.setMessageConverter(new JacksonJsonMessageConverter());
        BlockingQueue<Map<String, Object>> frames = new LinkedBlockingQueue<>();
        StompSession session = stompClient.connectAsync("ws://localhost:" + port + "/ws", new StompSessionHandlerAdapter() {
        }).get(10, TimeUnit.SECONDS);
        try {
            session.subscribe("/topic/tags", new StompFrameHandler() {
                @Override
                public Type getPayloadType(StompHeaders headers) {
                    return Map.class;
                }

                @Override
                @SuppressWarnings("unchecked")
                public void handleFrame(StompHeaders headers, Object payload) {
                    frames.add((Map<String, Object>) payload);
                }
            });
            await().atMost(Duration.ofSeconds(30)).until(() -> {
                Map<String, Object> frame = frames.poll(2, TimeUnit.SECONDS);
                return frame != null && frame.containsKey("ts") && frame.get("values") instanceof Map<?, ?> values
                        && values.containsKey("H-101.O2");
            });
        } finally {
            session.disconnect();
            stompClient.stop();
        }
    }

    private static KafkaConsumer<String, String> minuteConsumer() {
        Properties props = new Properties();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, KAFKA.getBootstrapServers());
        props.put(ConsumerConfig.GROUP_ID_CONFIG, "historian-test");
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        return new KafkaConsumer<>(props, new StringDeserializer(), new StringDeserializer());
    }
}
