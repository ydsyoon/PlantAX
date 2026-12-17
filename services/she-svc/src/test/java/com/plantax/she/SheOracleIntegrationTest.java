package com.plantax.she;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.she.gas.AlarmState;
import com.plantax.she.gas.Gas;
import com.plantax.she.gas.GasMonitoringService;
import com.plantax.she.gas.GasPayloadParser;
import com.plantax.she.gas.GasViews;
import com.plantax.she.ppe.PpeService;
import com.plantax.she.support.PlantEventPublisher;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.oracle.OracleContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
class SheOracleIntegrationTest {

    @Container
    static final OracleContainer ORACLE = new OracleContainer("gvenzl/oracle-free:23.26.4-slim-faststart")
            .withUsername("she")
            .withPassword("plantax");

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", ORACLE::getJdbcUrl);
        registry.add("spring.datasource.username", ORACLE::getUsername);
        registry.add("spring.datasource.password", ORACLE::getPassword);
        registry.add("spring.kafka.listener.auto-startup", () -> "false");
        registry.add("spring.kafka.bootstrap-servers", () -> "localhost:1");
        registry.add("plantax.rag.url", () -> "http://localhost:1");
        registry.add("plantax.sim.url", () -> "http://localhost:1");
    }

    @MockitoBean
    PlantEventPublisher events;

    @Autowired
    MockMvc mvc;

    @Autowired
    JsonMapper json;

    @Autowired
    JdbcClient jdbc;

    @Autowired
    GasMonitoringService gas;

    @Autowired
    PpeService ppe;

    private static MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request, String user, String roles) {
        return request.header("X-User-Id", user).header("X-User-Roles", roles).contentType(MediaType.APPLICATION_JSON);
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private String createPermit(String equipmentId, Instant start) throws Exception {
        JsonNode created = body(mvc.perform(as(post("/api/she/permits"), "mt1", "MAINTAINER").content("""
                {"equipmentId":"%s","workType":"HOT","description":"플랜지 용접","plannedStart":"%s","plannedEnd":"%s","workOrderNo":"WO-2026-0013"}
                """.formatted(equipmentId, start, start.plus(Duration.ofHours(4))))).andExpect(status().isCreated()));
        String permitNo = created.get("permitNo").asString();
        await().atMost(Duration.ofSeconds(30)).until(() -> "RISK_ASSESSED".equals(statusOf(permitNo)));
        return permitNo;
    }

    private String statusOf(String permitNo) throws Exception {
        return body(mvc.perform(get("/api/she/permits/" + permitNo))).get("status").asString();
    }

    private void driveToApprovalPending(String permitNo) throws Exception {
        mvc.perform(as(post("/api/she/permits/%s/risk-assessment/confirm".formatted(permitNo)), "sm1", "SAFETY_MANAGER"))
                .andExpect(jsonPath("$.status").value("GAS_TEST_PENDING"));
        mvc.perform(as(post("/api/she/permits/%s/gas-tests".formatted(permitNo)), "sm1", "SAFETY_MANAGER")
                        .content("{\"h2sPpm\":0.2,\"lelPct\":0.3,\"o2Pct\":20.9,\"detectorId\":\"PORTABLE-02\"}"))
                .andExpect(jsonPath("$.result").value("PASS"));
        mvc.perform(as(post("/api/she/permits/%s/loto".formatted(permitNo)), "op1", "OPERATOR")
                        .content("{\"points\":[{\"tag\":\"P-101-MV-01\",\"isolationType\":\"VALVE\",\"lockNo\":\"L-1\"}],\"verifiedBy\":\"op1\"}"))
                .andExpect(jsonPath("$.status").value("APPROVAL_PENDING"));
    }

    @Test
    void permitLifecycleWithEveryApprovalGate() throws Exception {
        Instant start = Instant.now().plus(Duration.ofMinutes(10));
        String permitNo = createPermit("P-101", start);

        JsonNode assessed = body(mvc.perform(get("/api/she/permits/" + permitNo)));
        assertThat(permitNo).matches("PTW-\\d{4}-\\d{4}");
        assertThat(assessed.get("riskAssessment").get("model").asString()).isEqualTo("template");
        assertThat(assessed.get("riskAssessment").get("confirmed").asBoolean()).isFalse();
        assertThat(assessed.get("riskAssessment").get("hazards").size()).isGreaterThan(0);
        assertThat(assessed.get("allowedActions").toString()).contains("CONFIRM_RISK");

        mvc.perform(as(post("/api/she/permits/%s/risk-assessment/confirm".formatted(permitNo)), "op1", "OPERATOR"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        mvc.perform(as(post("/api/she/permits/%s/risk-assessment/confirm".formatted(permitNo)), "sm1", "SAFETY_MANAGER"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("GAS_TEST_PENDING"));

        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(permitNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("GAS_TEST_REQUIRED"));

        mvc.perform(as(post("/api/she/permits/%s/gas-tests".formatted(permitNo)), "sm1", "SAFETY_MANAGER")
                        .content("{\"h2sPpm\":0.5,\"lelPct\":1.5,\"o2Pct\":20.9}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.result").value("FAIL"))
                .andExpect(jsonPath("$.violations[0]").value("LEL 1.5% ≥ 1%"));
        assertThat(statusOf(permitNo)).isEqualTo("GAS_TEST_PENDING");

        mvc.perform(as(post("/api/she/permits/%s/gas-tests".formatted(permitNo)), "sm1", "SAFETY_MANAGER")
                        .content("{\"h2sPpm\":0.5,\"lelPct\":0.2,\"o2Pct\":20.9}"))
                .andExpect(jsonPath("$.result").value("PASS"));
        assertThat(statusOf(permitNo)).isEqualTo("LOTO_PENDING");

        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(permitNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("LOTO_REQUIRED"));

        mvc.perform(as(post("/api/she/permits/%s/loto".formatted(permitNo)), "op1", "OPERATOR").content("""
                        {"points":[{"tag":"P-101-MV-01","isolationType":"VALVE","lockNo":"L-0311"},{"tag":"P-101-MCC-01","isolationType":"ELECTRICAL","lockNo":"L-0312"}],"verifiedBy":"op1"}
                        """))
                .andExpect(jsonPath("$.status").value("APPROVAL_PENDING"))
                .andExpect(jsonPath("$.lotoPoints.length()").value(2));

        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(permitNo)), "op1", "OPERATOR"))
                .andExpect(status().isForbidden());
        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(permitNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));
        mvc.perform(as(post("/api/she/permits/%s/start".formatted(permitNo)), "mt1", "MAINTAINER"))
                .andExpect(jsonPath("$.status").value("IN_PROGRESS"));
        mvc.perform(as(post("/api/she/permits/%s/cancel".formatted(permitNo)), "mt1", "MAINTAINER"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));

        JsonNode second = body(mvc.perform(as(post("/api/she/permits"), "mt1", "MAINTAINER").content("""
                {"equipmentId":"P-101","workType":"COLD","description":"인접 플랜지 볼트 체결","plannedStart":"%s","plannedEnd":"%s"}
                """.formatted(start.plus(Duration.ofHours(1)), start.plus(Duration.ofHours(3))))).andExpect(status().isCreated()));
        String secondNo = second.get("permitNo").asString();
        assertThat(second.get("simopsConflicts").get(0).get("permitNo").asString()).isEqualTo(permitNo);
        assertThat(second.get("simopsConflicts").get(0).get("status").asString()).isEqualTo("IN_PROGRESS");
        await().atMost(Duration.ofSeconds(30)).until(() -> "RISK_ASSESSED".equals(statusOf(secondNo)));
        driveToApprovalPending(secondNo);
        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(secondNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SIMOPS_CONFLICT"))
                .andExpect(jsonPath("$.details.conflicts[0].permitNo").value(permitNo));

        mvc.perform(as(post("/api/she/permits/%s/close".formatted(permitNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(jsonPath("$.status").value("CLOSED"));

        jdbc.sql("UPDATE GAS_TEST SET MEASURED_AT = SYSTIMESTAMP - INTERVAL '3' HOUR WHERE PERMIT_ID = (SELECT ID FROM PERMIT WHERE PERMIT_NO = :no)")
                .param("no", secondNo).update();
        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(secondNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("GAS_TEST_REQUIRED"))
                .andExpect(jsonPath("$.details.revertedTo").value("GAS_TEST_PENDING"));
        assertThat(statusOf(secondNo)).isEqualTo("GAS_TEST_PENDING");

        mvc.perform(as(post("/api/she/permits/%s/gas-tests".formatted(secondNo)), "sm1", "SAFETY_MANAGER")
                        .content("{\"h2sPpm\":0.1,\"lelPct\":0.1,\"o2Pct\":20.9}"))
                .andExpect(jsonPath("$.result").value("PASS"));
        assertThat(statusOf(secondNo)).isEqualTo("APPROVAL_PENDING");
        mvc.perform(as(post("/api/she/permits/%s/approve".formatted(secondNo)), "pa1", "PERMIT_AUTHORITY"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("APPROVED"));

        JsonNode closed = body(mvc.perform(get("/api/she/permits/" + permitNo)));
        List<String> path = closed.get("history").valueStream().map(entry -> entry.get("to").asString()).toList();
        assertThat(path).containsExactly("REQUESTED", "RISK_ASSESSED", "GAS_TEST_PENDING", "LOTO_PENDING", "APPROVAL_PENDING",
                "APPROVED", "IN_PROGRESS", "CLOSED");
        assertThat(closed.get("history").get(7).get("by").asString()).isEqualTo("pa1");
        assertThat(closed.get("allowedActions").size()).isZero();

        mvc.perform(get("/api/she/permits").param("status", "APPROVED,IN_PROGRESS"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].permitNo").value(secondNo));
        mvc.perform(get("/api/she/stats/daily").param("date", java.time.LocalDate.now(com.plantax.she.support.PlantClock.PLANT_ZONE).toString()))
                .andExpect(jsonPath("$.ptwIssued").value(2))
                .andExpect(jsonPath("$.ptwRequested").value(2));
    }

    @Test
    void gasAlarmsArePublishedOnlyOnStateChanges() throws Exception {
        Instant t = Instant.now();
        double[] h2s = {0.4, 12.5, 13.0, 16.0, 12.0, 9.5, 8.0, 0.5};
        List<Optional<GasViews.AlarmMessage>> results = new java.util.ArrayList<>();
        for (int i = 0; i < h2s.length; i++) {
            results.add(gas.onReading(new GasPayloadParser.Reading("GD-101", Gas.H2S, h2s[i], t.plusSeconds(i))));
            if (i == 3) {
                mvc.perform(get("/api/she/gas/detectors"))
                        .andExpect(jsonPath("$[0].id").value("GD-101"))
                        .andExpect(jsonPath("$[0].level").value("SECOND"))
                        .andExpect(jsonPath("$[0].readings.H2S").value(16.0))
                        .andExpect(jsonPath("$[0].x").value(12.5));
                mvc.perform(get("/api/she/gas/alarms").param("active", "true"))
                        .andExpect(jsonPath("$.length()").value(1))
                        .andExpect(jsonPath("$[0].state").value("ESCALATED"));
            }
        }

        assertThat(results.stream().filter(Optional::isPresent).map(r -> r.get().state()).toList())
                .containsExactly(AlarmState.RAISED, AlarmState.ESCALATED, AlarmState.CLEARED);
        ArgumentCaptor<Object> sent = ArgumentCaptor.forClass(Object.class);
        verify(events, atLeastOnce()).sendJson(eq(GasMonitoringService.ALARM_TOPIC), eq("GD-101"), sent.capture());
        assertThat(sent.getAllValues()).hasSize(3);
        String alarmId = results.get(1).orElseThrow().alarmId();

        mvc.perform(as(post("/api/she/gas/alarms/%s/ack".formatted(alarmId)), "op1", "OPERATOR"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.acknowledged").value(true))
                .andExpect(jsonPath("$.ackedBy").value("op1"))
                .andExpect(jsonPath("$.peakValue").value(16.0));
        mvc.perform(get("/api/she/gas/detectors")).andExpect(jsonPath("$[0].level").value("NORMAL"));
        mvc.perform(get("/api/she/gas/alarms").param("active", "true")).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void ppeIncidentsAndMoc() throws Exception {
        assertThat(ppe.record(new PpeService.PpeMessage("evt-it-1", System.currentTimeMillis(), "CAM-01", "P-101 정비구역", "NO_HELMET",
                0.87, List.of(10.0, 20.0, 30.0, 40.0), "/api/ai/vision/snapshots/evt-it-1.jpg", "ppe-yolo26n@1"))).isTrue();
        assertThat(ppe.record(new PpeService.PpeMessage("evt-it-1", null, "CAM-01", "P-101 정비구역", "NO_HELMET", 0.87, null, null, null))).isFalse();
        mvc.perform(get("/api/she/ppe/violations").param("hours", "1"))
                .andExpect(jsonPath("$[0].eventId").value("evt-it-1"))
                .andExpect(jsonPath("$[0].bbox[2]").value(30.0));
        mvc.perform(get("/api/she/ppe/heatmap"))
                .andExpect(jsonPath("$[0].zone").value("P-101 정비구역"))
                .andExpect(jsonPath("$[0].count").isNumber());

        mvc.perform(as(post("/api/she/incidents"), "op1", "OPERATOR").content("""
                        {"type":"NEAR_MISS","title":"H2S 경보 중 정비구역 진입","description":"경보 확인 전 진입","unit":"CDU-1","equipmentId":"P-101",
                         "whys":["경보 미인지","경광등 사각지대"],"actions":[{"description":"경광등 추가 설치","owner":"mt1","dueDate":"2027-01-15","status":"OPEN"}]}
                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.incidentNo").value(org.hamcrest.Matchers.startsWith("INC-")))
                .andExpect(jsonPath("$.whys[1]").value("경광등 사각지대"))
                .andExpect(jsonPath("$.actions[0].dueDate").value("2027-01-15"));
        mvc.perform(get("/api/she/incidents")).andExpect(jsonPath("$.length()").value(5));

        JsonNode moc = body(mvc.perform(as(post("/api/she/mocs"), "op1", "OPERATOR").content("""
                        {"title":"H-101 O2 설정값 하향","equipmentId":"H-101","changeType":"SETPOINT","before":"4.0","after":"2.0","reason":"에너지 최적화 권고"}
                        """)).andExpect(status().isCreated()));
        assertThat(moc.get("setpointTag").asString()).isEqualTo("H-101.O2_SP");
        String id = moc.get("id").asString();
        mvc.perform(as(post("/api/she/mocs/%s/approve".formatted(id)), "op1", "OPERATOR")).andExpect(status().isForbidden());
        mvc.perform(as(post("/api/she/mocs/%s/approve".formatted(id)), "sm1", "SAFETY_MANAGER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"))
                .andExpect(jsonPath("$.applied").value(false));
        mvc.perform(as(post("/api/she/mocs/%s/approve".formatted(id)), "sm1", "SAFETY_MANAGER"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_STATE"));
        mvc.perform(as(post("/api/she/mocs"), "op1", "OPERATOR")
                        .content("{\"title\":\"x\",\"equipmentId\":\"GD-101\",\"changeType\":\"SETPOINT\",\"after\":\"5\"}"))
                .andExpect(status().isUnprocessableContent()).andExpect(jsonPath("$.code").value("SETPOINT_UNRESOLVED"));
    }
}
