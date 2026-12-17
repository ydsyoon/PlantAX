package com.plantax.batch;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.batch.support.PlantClock;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.oracle.OracleContainer;

@SpringBootTest(properties = "plantax.batch.scheduling.enabled=false")
@AutoConfigureMockMvc
@Testcontainers
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class BatchOracleIntegrationTest {

    @Container
    static final OracleContainer ORACLE = new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart")
            .withUsername("batch")
            .withPassword("plantax");

    static final LocalDate YESTERDAY = LocalDate.now(PlantClock.PLANT_ZONE).minusDays(1);
    static final AtomicBoolean ASSET_DOWN = new AtomicBoolean();
    static final HttpServer UPSTREAM = startUpstream();

    private static HttpServer startUpstream() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/api/production/results", exchange -> respond(exchange, 200, """
                    [{"date":"%s","crudeFeedT":10777.0,"products":{"NAPHTHA":1640.0},"yieldPct":{"NAPHTHA":15.22},
                      "massBalance":{"inT":10777.0,"outT":10744.0,"imbalancePct":0.01,"alarm":false},"energy":{"fuelT":229.6,"fuelIntensity":21.3}}]
                    """.formatted(YESTERDAY)));
            server.createContext("/api/asset/stats/daily", exchange -> respond(exchange, ASSET_DOWN.get() ? 503 : 200,
                    "{\"woOpened\":4,\"woClosed\":3,\"pdmCreated\":1,\"openWorkOrders\":6}"));
            server.createContext("/api/she/stats/daily", exchange -> respond(exchange, 200,
                    "{\"ptwRequested\":7,\"ptwIssued\":6,\"ptwClosed\":5,\"gasAlarms\":2,\"ppeViolations\":9,\"incidents\":1}"));
            server.createContext("/api/historian/stats", exchange -> respond(exchange, 200,
                    "{\"rows\":3110400,\"tags\":36,\"firstTs\":0,\"lastTs\":0,\"gapsOver5s\":0}"));
            server.start();
            return server;
        } catch (IOException failed) {
            throw new UncheckedIOException(failed);
        }
    }

    private static void respond(com.sun.net.httpserver.HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
        exchange.close();
    }

    @AfterAll
    static void stopUpstream() {
        UPSTREAM.stop(0);
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        String upstream = "http://127.0.0.1:" + UPSTREAM.getAddress().getPort();
        registry.add("spring.datasource.url", ORACLE::getJdbcUrl);
        registry.add("spring.datasource.username", ORACLE::getUsername);
        registry.add("spring.datasource.password", ORACLE::getPassword);
        registry.add("plantax.upstream.production-url", () -> upstream);
        registry.add("plantax.upstream.asset-url", () -> upstream);
        registry.add("plantax.upstream.she-url", () -> upstream);
        registry.add("plantax.upstream.historian-url", () -> upstream);
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @Test
    @Order(1)
    void seededKpiHistoryCoversThirtyDays() throws Exception {
        mvc.perform(get("/api/batch/kpi").param("days", "30"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(30))
                .andExpect(jsonPath("$[29].date").value(YESTERDAY.toString()))
                .andExpect(jsonPath("$[0].date").value(YESTERDAY.minusDays(29).toString()))
                .andExpect(jsonPath("$[0].crudeFeedT").isNumber())
                .andExpect(jsonPath("$[0].naphthaYieldPct").isNumber())
                .andExpect(jsonPath("$[0].fuelIntensity").isNumber())
                .andExpect(jsonPath("$[0].woOpened").isNumber())
                .andExpect(jsonPath("$[0].woClosed").isNumber())
                .andExpect(jsonPath("$[0].ptwIssued").isNumber())
                .andExpect(jsonPath("$[0].gasAlarms").isNumber())
                .andExpect(jsonPath("$[0].ppeViolations").isNumber())
                .andExpect(jsonPath("$[0].source").value("SEED"));
        mvc.perform(get("/api/batch/kpi").param("days", "7")).andExpect(jsonPath("$.length()").value(7));
        mvc.perform(get("/api/batch/reports/daily").param("date", YESTERDAY.minusDays(3).toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.source").value("SEED"))
                .andExpect(jsonPath("$.production.products.NAPHTHA").isNumber())
                .andExpect(jsonPath("$.production.massBalance.inT").isNumber());
        mvc.perform(get("/api/batch/reports/daily").param("date", "2020-01-01"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @Order(2)
    void dailyKpiJobAggregatesUpstreamsIntoKpiDaily() throws Exception {
        mvc.perform(post("/api/batch/jobs/dailyKpiJob/run").header("X-User-Id", "admin1").header("X-User-Roles", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobName").value("dailyKpiJob"))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.readCount").value(1))
                .andExpect(jsonPath("$.writeCount").value(1))
                .andExpect(jsonPath("$.parameters.date").value(YESTERDAY.toString()))
                .andExpect(jsonPath("$.parameters.trigger").value("manual:admin1"));

        mvc.perform(get("/api/batch/kpi").param("days", "1"))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].date").value(YESTERDAY.toString()))
                .andExpect(jsonPath("$[0].crudeFeedT").value(10777.0))
                .andExpect(jsonPath("$[0].naphthaYieldPct").value(15.22))
                .andExpect(jsonPath("$[0].fuelIntensity").value(21.3))
                .andExpect(jsonPath("$[0].woOpened").value(4))
                .andExpect(jsonPath("$[0].woClosed").value(3))
                .andExpect(jsonPath("$[0].ptwIssued").value(6))
                .andExpect(jsonPath("$[0].gasAlarms").value(2))
                .andExpect(jsonPath("$[0].ppeViolations").value(9))
                .andExpect(jsonPath("$[0].source").value("JOB"));
        mvc.perform(get("/api/batch/reports/daily"))
                .andExpect(jsonPath("$.date").value(YESTERDAY.toString()))
                .andExpect(jsonPath("$.production.massBalance.outT").value(10744.0))
                .andExpect(jsonPath("$.safety.ptwRequested").value(7))
                .andExpect(jsonPath("$.maintenance.openWorkOrders").value(6));
    }

    @Test
    @Order(3)
    void unavailableUpstreamKeepsPreviousValuesAndBackfillsRange() throws Exception {
        ASSET_DOWN.set(true);
        try {
            mvc.perform(post("/api/batch/jobs/dailyKpiJob/run").param("days", "3"))
                    .andExpect(jsonPath("$.status").value("COMPLETED"))
                    .andExpect(jsonPath("$.readCount").value(3))
                    .andExpect(jsonPath("$.parameters.days").value("3"));
        } finally {
            ASSET_DOWN.set(false);
        }
        mvc.perform(get("/api/batch/kpi").param("days", "3"))
                .andExpect(jsonPath("$[2].woOpened").value(4))
                .andExpect(jsonPath("$[2].unavailableSources[0]").value("asset"))
                .andExpect(jsonPath("$[1].unavailableSources[0]").value("production"))
                .andExpect(jsonPath("$[1].crudeFeedT").isNumber())
                .andExpect(jsonPath("$[1].ptwIssued").value(6));
        mvc.perform(post("/api/batch/jobs/dailyKpiJob/run").param("date", LocalDate.now(PlantClock.PLANT_ZONE).plusDays(2).toString()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_DATE"));
        mvc.perform(post("/api/batch/jobs/unknownJob/run")).andExpect(status().isNotFound());
    }

    @Test
    @Order(4)
    void retentionJobRecordsHistorianQualityAndPurgesOldRows() throws Exception {
        jdbc.sql("INSERT INTO KPI_DAILY (KPI_DATE, CRUDE_FEED_T, SOURCE, CREATED_AT, UPDATED_AT) VALUES (DATE '2020-01-01', 1, 'SEED', SYSTIMESTAMP, SYSTIMESTAMP)")
                .update();

        mvc.perform(post("/api/batch/jobs/retentionJob/run"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobName").value("retentionJob"))
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        assertThat(jdbc.sql("SELECT COUNT(*) FROM KPI_DAILY WHERE KPI_DATE = DATE '2020-01-01'").query(Long.class).single()).isZero();
        assertThat(jdbc.sql("SELECT ROWS_COUNT FROM HISTORIAN_QUALITY WHERE STATUS = 'OK'").query(Long.class).list()).containsExactly(3110400L);
        mvc.perform(get("/api/batch/jobs"))
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].jobName").value("retentionJob"))
                .andExpect(jsonPath("$[2].jobName").value("dailyKpiJob"));
        mvc.perform(get("/api/batch/jobs").param("jobName", "dailyKpiJob")).andExpect(jsonPath("$.length()").value(2));
    }
}
