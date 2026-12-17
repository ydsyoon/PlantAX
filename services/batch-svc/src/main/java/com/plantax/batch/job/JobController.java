package com.plantax.batch.job;

import com.plantax.common.web.CurrentUser;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/batch/jobs")
@Tag(name = "Jobs", description = "Spring Batch 잡 실행 이력과 수동 실행")
public class JobController {

    private final JobService jobs;

    public JobController(JobService jobs) {
        this.jobs = jobs;
    }

    @GetMapping
    @Operation(summary = "잡 실행 이력 (최신순)")
    public List<JobExecutionView> executions(@RequestParam(required = false) String jobName, @RequestParam(defaultValue = "50") int limit) {
        return jobs.executions(jobName, limit);
    }

    @PostMapping("/{jobName}/run")
    @Operation(summary = "dailyKpiJob·retentionJob 수동 실행 (dailyKpiJob은 date·days로 재집계 범위 지정)")
    public JobExecutionView run(@PathVariable String jobName, @RequestParam(required = false) String date,
            @RequestParam(required = false) Integer days) {
        return jobs.run(jobName, date, days, "manual:" + CurrentUser.get().id());
    }
}
