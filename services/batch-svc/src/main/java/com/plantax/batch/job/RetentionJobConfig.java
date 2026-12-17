package com.plantax.batch.job;

import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.Step;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.repeat.RepeatStatus;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;

@Configuration(proxyBeanMethods = false)
public class RetentionJobConfig {

    public static final String JOB_NAME = "retentionJob";

    @Bean
    Job retentionJob(JobRepository jobRepository, Step historianQualityStep, Step purgeStep) {
        return new JobBuilder(JOB_NAME, jobRepository).start(historianQualityStep).next(purgeStep).build();
    }

    @Bean
    Step historianQualityStep(JobRepository jobRepository, PlatformTransactionManager transactionManager, RetentionTasks tasks) {
        return new StepBuilder("historianQualityStep", jobRepository)
                .tasklet((contribution, context) -> {
                    contribution.incrementWriteCount(tasks.recordHistorianQuality());
                    return RepeatStatus.FINISHED;
                }, transactionManager)
                .build();
    }

    @Bean
    Step purgeStep(JobRepository jobRepository, PlatformTransactionManager transactionManager, RetentionTasks tasks) {
        return new StepBuilder("purgeStep", jobRepository)
                .tasklet((contribution, context) -> {
                    contribution.incrementWriteCount(tasks.purge(context.getStepContext().getStepExecution().getJobExecution().getId()));
                    return RepeatStatus.FINISHED;
                }, transactionManager)
                .build();
    }
}
