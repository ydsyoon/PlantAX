package com.plantax.she.permit;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.plantax.common.web.ApiException;
import com.plantax.common.web.ApiExceptionHandler;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(PermitController.class)
@Import(ApiExceptionHandler.class)
class PermitControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private PermitService service;

    private static PermitViews.PermitView permit(PermitStatus status) {
        Instant at = Instant.parse("2026-12-17T00:00:00Z");
        return new PermitViews.PermitView("PTW-2026-0413", "P-101", WorkType.HOT, "용접", status, "mt1", at, at.plusSeconds(28800),
                "WO-2026-0013", null, List.of(), List.of(),
                List.of(new PermitApprovalPolicy.Conflict("PTW-2026-0410", PermitStatus.IN_PROGRESS, "P-101")),
                List.of(new PermitViews.HistoryView(null, "REQUESTED", "mt1", at, null)),
                PermitStateMachine.allowedActions(status), null, at, at);
    }

    @Test
    void createReturns201WithSimopsWarning() throws Exception {
        when(service.create(any(), any())).thenReturn(permit(PermitStatus.REQUESTED));

        mvc.perform(post("/api/she/permits").contentType(MediaType.APPLICATION_JSON).content("""
                        {"equipmentId":"P-101","workType":"HOT","description":"용접","plannedStart":"2026-12-17T09:00:00+09:00","plannedEnd":"2026-12-17T17:00:00+09:00","workOrderNo":"WO-2026-0013"}
                        """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.permitNo").value("PTW-2026-0413"))
                .andExpect(jsonPath("$.status").value("REQUESTED"))
                .andExpect(jsonPath("$.simopsConflicts[0].permitNo").value("PTW-2026-0410"))
                .andExpect(jsonPath("$.history[0].to").value("REQUESTED"))
                .andExpect(jsonPath("$.allowedActions[0]").value("REJECT"));
    }

    @Test
    void createRejectsUnknownWorkType() throws Exception {
        mvc.perform(post("/api/she/permits").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"equipmentId\":\"P-101\",\"workType\":\"WARM\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    @Test
    void gasTestRequiresMeasurements() throws Exception {
        mvc.perform(post("/api/she/permits/PTW-2026-0413/gas-tests").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"h2sPpm\":1.0}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.details.lelPct").exists())
                .andExpect(jsonPath("$.details.o2Pct").exists());
    }

    @Test
    void gasTestReturns201WithResult() throws Exception {
        when(service.recordGasTest(eq("PTW-2026-0413"), any(), any())).thenReturn(new PermitViews.GasTestView(7L, 15.0, 0.0, 20.9, "FAIL",
                List.of("H2S 15.0ppm ≥ 10ppm"), "sm1", "PORTABLE-01", Instant.parse("2026-12-17T00:10:00Z")));

        mvc.perform(post("/api/she/permits/PTW-2026-0413/gas-tests").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"h2sPpm\":15.0,\"lelPct\":0,\"o2Pct\":20.9,\"measuredBy\":\"sm1\",\"detectorId\":\"PORTABLE-01\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.result").value("FAIL"))
                .andExpect(jsonPath("$.violations[0]").value("H2S 15.0ppm ≥ 10ppm"))
                .andExpect(jsonPath("$.measuredAt").value("2026-12-17T00:10:00Z"));
    }

    @Test
    void approveGateViolationIs409WithCode() throws Exception {
        when(service.approve(eq("PTW-2026-0413"), any())).thenThrow(new ApiException(HttpStatus.CONFLICT, "GAS_TEST_REQUIRED",
                "The latest passing gas test is older than 2 hours", Map.of("revertedTo", "GAS_TEST_PENDING")));

        mvc.perform(post("/api/she/permits/PTW-2026-0413/approve").header("X-User-Id", "pa1").header("X-User-Roles", "PERMIT_AUTHORITY"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("GAS_TEST_REQUIRED"))
                .andExpect(jsonPath("$.details.revertedTo").value("GAS_TEST_PENDING"));
    }

    @Test
    void forbiddenRoleIs403() throws Exception {
        when(service.approve(eq("PTW-2026-0413"), any())).thenThrow(new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "APPROVE requires one of [PERMIT_AUTHORITY, ADMIN]"));

        mvc.perform(post("/api/she/permits/PTW-2026-0413/approve").header("X-User-Id", "op1").header("X-User-Roles", "OPERATOR"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("FORBIDDEN"));
    }

    @Test
    void unknownPermitIs404() throws Exception {
        when(service.detail("PTW-1999-0001")).thenThrow(ApiException.notFound("Permit", "PTW-1999-0001"));

        mvc.perform(get("/api/she/permits/PTW-1999-0001"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }
}
