package com.plantax.production;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.production.config.Topics;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.oracle.OracleContainer;
import org.testcontainers.utility.DockerImageName;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class ProductionIntegrationTest {

    @Container
    @ServiceConnection
    static final OracleContainer ORACLE = new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart")
            .withUsername("production")
            .withPassword("plantax")
            .withStartupTimeout(Duration.ofMinutes(5));

    @Container
    @ServiceConnection
    static final KafkaContainer KAFKA = new KafkaContainer(DockerImageName.parse("apache/kafka-native:4.4.0"));

    static final AtomicReference<String> LAB_LATEST = new AtomicReference<>();
    static final HttpServer SIM = startSimStub();

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("plantax.production.sim-url", () -> "http://localhost:" + SIM.getAddress().getPort());
        registry.add("plantax.production.recompute-interval-ms", () -> "1000");
        registry.add("plantax.production.lab-poll-interval-ms", () -> "1000");
    }

    @AfterAll
    static void stopSim() {
        SIM.stop(0);
    }

    @Autowired
    MockMvc mockMvc;

    @Autowired
    KafkaTemplate<String, String> kafkaTemplate;

    @Autowired
    JdbcClient jdbcClient;

    @Test
    void seedsHistoryOnFirstStart() throws Exception {
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM PRODUCTION_RESULT_DAILY").query(Long.class).single()).isGreaterThanOrEqualTo(30);
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM PRODUCTION_PLAN").query(Long.class).single()).isGreaterThan(30);
        mockMvc.perform(get("/api/production/results").param("days", "7"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(7)))
                .andExpect(jsonPath("$[0].products.NAPHTHA", notNullValue()))
                .andExpect(jsonPath("$[0].plan.crudeFeedT").value(10800.0))
                .andExpect(jsonPath("$[5].source").value("SEED"))
                .andExpect(jsonPath("$[5].hours").value(24));
        mockMvc.perform(get("/api/production/kpi/today"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.date", notNullValue()))
                .andExpect(jsonPath("$.products.RESIDUE", notNullValue()))
                .andExpect(jsonPath("$.yieldPct.DIESEL", notNullValue()))
                .andExpect(jsonPath("$.massBalance.alarm").isBoolean())
                .andExpect(jsonPath("$.energy.fuelIntensity", notNullValue()));
    }

    @Test
    void buildsHourlyResultsAndMassBalanceFromMinuteAggregates() throws Exception {
        Instant currentHour = Instant.now().truncatedTo(ChronoUnit.HOURS);
        Instant previousHour = currentHour.minus(1, ChronoUnit.HOURS);
        Map<String, Double> balanced = Map.of(
                "C-101.FEED_FLOW", 450.0, "C-101.LPG_FLOW", 11.25, "C-101.NAPHTHA_FLOW", 67.5, "C-101.KERO_FLOW", 54.0,
                "C-101.DIESEL_FLOW", 112.5, "C-101.RESID_FLOW", 203.4, "H-101.FUEL_FLOW", 9.6, "P-101.VIB", 2.0);
        for (int minute = 0; minute < 2; minute++) {
            long bucket = currentHour.plusSeconds(60L * minute).toEpochMilli();
            balanced.forEach((tag, avg) -> sendMinute(tag, bucket, avg));
            long biasedBucket = previousHour.plusSeconds(60L * minute).toEpochMilli();
            balanced.forEach((tag, avg) -> sendMinute(tag, biasedBucket, tag.equals("C-101.RESID_FLOW") ? avg + 30 : avg));
        }
        kafkaTemplate.flush();

        await().atMost(Duration.ofSeconds(60)).untilAsserted(() -> mockMvc.perform(get("/api/production/mass-balance").param("hours", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].hour").value(previousHour.toString()))
                .andExpect(jsonPath("$[0].inT").value(15.0))
                .andExpect(jsonPath("$[0].alarm").value(true))
                .andExpect(jsonPath("$[1].hour").value(currentHour.toString()))
                .andExpect(jsonPath("$[1].inT").value(15.0))
                .andExpect(jsonPath("$[1].outT").value(14.96))
                .andExpect(jsonPath("$[1].imbalancePct").value(0.3))
                .andExpect(jsonPath("$[1].alarm").value(false)));

        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM TAG_MINUTE WHERE TAG = 'P-101.VIB'").query(Long.class).single()).isZero();
    }

    @Test
    void storesPredictionsAndMatchesLabSamples() throws Exception {
        long sampleTs = Instant.now().minusSeconds(120).toEpochMilli();
        kafkaTemplate.send(Topics.SOFTSENSOR, "CDU-1", "{\"ts\":" + (sampleTs + 3000) + ",\"simClockH\":12.0,\"unit\":\"CDU-1\","
                + "\"target\":\"NAPHTHA_T95\",\"value\":170.0,\"ciLo\":169.1,\"ciHi\":170.9,\"modelVersion\":\"softsensor-t95@2\","
                + "\"shap\":[{\"tag\":\"C-101.TOP_TEMP\",\"value\":1.4}]}");
        kafkaTemplate.flush();
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> mockMvc.perform(get("/api/production/softsensor/latest"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.prediction.value").value(170.0))
                .andExpect(jsonPath("$.prediction.shap[0].tag").value("C-101.TOP_TEMP")));

        LAB_LATEST.set("{\"sampleId\":\"LAB-000001\",\"sampleTs\":" + sampleTs + ",\"simClockH\":12.0,\"t95\":168.0}");

        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> mockMvc.perform(get("/api/production/lab-results"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].sampleId").value("LAB-000001"))
                .andExpect(jsonPath("$[0].predictedT95").value(170.0))
                .andExpect(jsonPath("$[0].errorPct").value(1.19)));
        mockMvc.perform(get("/api/production/softsensor").param("hours", "1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].labValue").value(168.0))
                .andExpect(jsonPath("$[0].ciLo").value(169.1));
        mockMvc.perform(get("/api/production/softsensor/latest"))
                .andExpect(jsonPath("$.lab.sampleId").value("LAB-000001"))
                .andExpect(jsonPath("$.mapeSamples").value(1))
                .andExpect(jsonPath("$.retrainRecommended").value(false));
    }

    @Test
    void managesPlansWithAuditColumns() throws Exception {
        String body = "{\"planDate\":\"2030-01-15\",\"crudeFeedT\":10500,\"targets\":{\"NAPHTHA\":1575,\"diesel\":2625}}";
        mockMvc.perform(post("/api/production/plans").contentType(MediaType.APPLICATION_JSON).content(body).header("X-User-Id", "op1"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.planDate").value("2030-01-15"))
                .andExpect(jsonPath("$.targets.DIESEL").value(2625.0))
                .andExpect(jsonPath("$.createdBy").value("op1"));
        mockMvc.perform(post("/api/production/plans").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("PLAN_EXISTS"));
        mockMvc.perform(put("/api/production/plans/2030-01-15").contentType(MediaType.APPLICATION_JSON).header("X-User-Id", "admin1")
                        .content("{\"planDate\":\"2030-01-15\",\"crudeFeedT\":10000,\"targets\":{\"LPG\":250}}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.crudeFeedT").value(10000.0))
                .andExpect(jsonPath("$.targets.LPG").value(250.0))
                .andExpect(jsonPath("$.targets.NAPHTHA").doesNotExist())
                .andExpect(jsonPath("$.createdBy").value("op1"))
                .andExpect(jsonPath("$.updatedBy").value("admin1"));
        mockMvc.perform(get("/api/production/plans").param("from", "2030-01-01").param("to", "2030-01-31"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));
        mockMvc.perform(post("/api/production/plans").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"planDate\":\"2030-01-16\",\"crudeFeedT\":10000,\"targets\":{\"JET\":1}}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_PRODUCT"));
        mockMvc.perform(post("/api/production/plans").contentType(MediaType.APPLICATION_JSON).content("{\"crudeFeedT\":-1}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"));
        mockMvc.perform(delete("/api/production/plans/2030-01-15")).andExpect(status().isNoContent());
        mockMvc.perform(get("/api/production/plans/2030-01-15"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    private void sendMinute(String tag, long bucket, double avg) {
        kafkaTemplate.send(Topics.TAG_1M, tag, "{\"tag\":\"" + tag + "\",\"bucket\":" + bucket + ",\"avg\":" + avg + ",\"min\":" + avg
                + ",\"max\":" + avg + ",\"count\":60}");
    }

    private static HttpServer startSimStub() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
            server.createContext("/api/sim/lab", exchange -> {
                String latest = LAB_LATEST.get();
                boolean isLatest = exchange.getRequestURI().getPath().endsWith("/latest");
                String response = latest == null ? null : isLatest ? latest : "[" + latest + "]";
                if (response == null) {
                    exchange.sendResponseHeaders(404, -1);
                    exchange.close();
                    return;
                }
                byte[] bytes = response.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "application/json");
                exchange.sendResponseHeaders(200, bytes.length);
                try (OutputStream out = exchange.getResponseBody()) {
                    out.write(bytes);
                }
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
