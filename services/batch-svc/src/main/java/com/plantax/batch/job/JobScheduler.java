package com.plantax.batch.job;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "plantax.batch.scheduling.enabled", havingValue = "true", matchIfMissing = true)
public class JobScheduler {

    private static final Logger log = LoggerFactory.getLogger(JobScheduler.class);

    private final JobService jobs;

    public JobScheduler(JobService jobs) {
        this.jobs = jobs;
    }

    @Scheduled(cron = "${plantax.batch.daily-kpi-cron:0 10 0 * * *}", zone = "${plantax.batch.zone:Asia/Seoul}")
    public void dailyKpi() {
        launch(DailyKpiJobConfig.JOB_NAME);
    }

    @Scheduled(cron = "${plantax.batch.retention-cron:0 30 3 * * *}", zone = "${plantax.batch.zone:Asia/Seoul}")
    public void retention() {
        launch(RetentionJobConfig.JOB_NAME);
    }

    private void launch(String jobName) {
        try {
            JobExecutionView execution = jobs.run(jobName, null, null, "schedule");
            log.info("{} finished: {} ({})", jobName, execution.status(), execution.executionId());
        } catch (RuntimeException failure) {
            log.error("{} failed to start", jobName, failure);
        }
    }
}
