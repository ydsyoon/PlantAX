package com.plantax.batch.job;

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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(JobController.class)
@Import(ApiExceptionHandler.class)
class JobControllerTest {

    @Autowired
    MockMvc mvc;

    @MockitoBean
    JobService jobs;

    private static JobExecutionView view(String status) {
        Instant start = Instant.parse("2026-12-16T15:10:00Z");
        return new JobExecutionView(7L, "dailyKpiJob", status, status, null, start, start, start.plusMillis(850), 850L, 1, 1,
                Map.of("date", "2026-12-16", "days", "1"));
    }

    @Test
    void runsJobWithCallerAsTrigger() throws Exception {
        when(jobs.run(eq("dailyKpiJob"), eq("2026-12-16"), eq(null), eq("manual:admin1"))).thenReturn(view("COMPLETED"));

        mvc.perform(post("/api/batch/jobs/dailyKpiJob/run").param("date", "2026-12-16").header("X-User-Id", "admin1").header("X-User-Roles", "ADMIN"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.executionId").value(7))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.durationMs").value(850))
                .andExpect(jsonPath("$.parameters.date").value("2026-12-16"));
    }

    @Test
    void unknownJobIsNotFound() throws Exception {
        when(jobs.run(eq("nope"), any(), any(), any())).thenThrow(ApiException.notFound("Job", "nope"));

        mvc.perform(post("/api/batch/jobs/nope/run")).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void listsExecutions() throws Exception {
        when(jobs.executions(null, 50)).thenReturn(List.of(view("FAILED")));

        mvc.perform(get("/api/batch/jobs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].jobName").value("dailyKpiJob"))
                .andExpect(jsonPath("$[0].status").value("FAILED"))
                .andExpect(jsonPath("$[0].startTime").value("2026-12-16T15:10:00Z"));
    }
}
