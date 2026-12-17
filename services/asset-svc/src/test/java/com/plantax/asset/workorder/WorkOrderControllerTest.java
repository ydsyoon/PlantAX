package com.plantax.asset.workorder;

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

@WebMvcTest(WorkOrderController.class)
@Import(ApiExceptionHandler.class)
class WorkOrderControllerTest {

    @Autowired
    private MockMvc mvc;

    @MockitoBean
    private WorkOrderService service;

    private static WorkOrderViews.WorkOrderView view(WorkOrderStatus status) {
        return new WorkOrderViews.WorkOrderView("WO-2026-0013", "P-101", "점검", "설명", WorkOrderPriority.P2, WorkOrderType.PDM,
                status, null, "mt1", null, Instant.parse("2026-12-17T00:00:00Z"), Instant.parse("2026-12-17T00:00:00Z"),
                null, null, WorkOrderStateMachine.allowedActions(status),
                List.of(new WorkOrderViews.HistoryEntry("CREATE", null, "DRAFT", "mt1", Instant.parse("2026-12-17T00:00:00Z"), null)));
    }

    @Test
    void createReturns201WithWorkOrder() throws Exception {
        when(service.create(any(), any())).thenReturn(view(WorkOrderStatus.DRAFT));

        mvc.perform(post("/api/asset/work-orders").contentType(MediaType.APPLICATION_JSON)
                        .header("X-User-Id", "mt1").header("X-User-Roles", "MAINTAINER")
                        .content("""
                                {"equipmentId":"P-101","title":"점검","description":"설명","priority":"P2","type":"PDM"}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.woNo").value("WO-2026-0013"))
                .andExpect(jsonPath("$.status").value("DRAFT"))
                .andExpect(jsonPath("$.allowedActions[0]").value("SUBMIT"))
                .andExpect(jsonPath("$.history[0].to").value("DRAFT"));
    }

    @Test
    void createValidatesRequiredFields() throws Exception {
        mvc.perform(post("/api/asset/work-orders").contentType(MediaType.APPLICATION_JSON).content("{\"title\":\"x\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.details.equipmentId").exists());
    }

    @Test
    void invalidTransitionReturns409ErrorJson() throws Exception {
        when(service.transition(eq("WO-2026-0013"), eq(WorkOrderAction.START), any(), any()))
                .thenThrow(new ApiException(HttpStatus.CONFLICT, "INVALID_STATE", "Action START is not allowed in status DRAFT",
                        Map.of("status", "DRAFT")));

        mvc.perform(post("/api/asset/work-orders/WO-2026-0013/transition").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"START\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_STATE"))
                .andExpect(jsonPath("$.details.status").value("DRAFT"));
    }

    @Test
    void unknownActionIsBadRequest() throws Exception {
        mvc.perform(post("/api/asset/work-orders/WO-2026-0013/transition").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"EXPLODE\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    @Test
    void missingWorkOrderIs404() throws Exception {
        when(service.detail("WO-1999-0001")).thenThrow(ApiException.notFound("Work order", "WO-1999-0001"));

        mvc.perform(get("/api/asset/work-orders/WO-1999-0001"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void listPassesStatusFilter() throws Exception {
        when(service.list("DRAFT,REQUESTED", null)).thenReturn(List.of(view(WorkOrderStatus.DRAFT)));

        mvc.perform(get("/api/asset/work-orders").param("status", "DRAFT,REQUESTED"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].woNo").value("WO-2026-0013"));
    }
}
