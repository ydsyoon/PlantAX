package com.plantax.batch.job;

import com.plantax.batch.kpi.KpiAggregator;
import com.plantax.batch.kpi.KpiDaily;
import com.plantax.batch.kpi.KpiRepository;
import com.plantax.batch.support.PlantClock;
import java.time.Clock;
import java.time.LocalDate;
import org.springframework.batch.core.configuration.annotation.StepScope;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.builder.JobBuilder;
import org.springframework.batch.core.repository.JobRepository;
import org.springframework.batch.core.step.Step;
import org.springframework.batch.core.step.builder.StepBuilder;
import org.springframework.batch.infrastructure.item.ItemWriter;
import org.springframework.batch.infrastructure.item.support.ListItemReader;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.transaction.PlatformTransactionManager;

@Configuration(proxyBeanMethods = false)
public class DailyKpiJobConfig {

    public static final String JOB_NAME = "dailyKpiJob";

    @Bean
    Job dailyKpiJob(JobRepository jobRepository, Step aggregateKpiStep) {
        return new JobBuilder(JOB_NAME, jobRepository).start(aggregateKpiStep).build();
    }

    @Bean
    Step aggregateKpiStep(JobRepository jobRepository, PlatformTransactionManager transactionManager, ListItemReader<LocalDate> kpiDateReader,
            KpiAggregator aggregator, ItemWriter<KpiDaily> kpiWriter) {
        return new StepBuilder("aggregateKpiStep", jobRepository)
                .<LocalDate, KpiDaily>chunk(7)
                .transactionManager(transactionManager)
                .reader(kpiDateReader)
                .processor(aggregator)
                .writer(kpiWriter)
                .build();
    }

    @Bean
    @StepScope
    ListItemReader<LocalDate> kpiDateReader(@Value("#{jobParameters['date']}") String date, @Value("#{jobParameters['days']}") String days,
            Clock clock) {
        return new ListItemReader<>(KpiDateRange.resolve(date, days, LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE))));
    }

    @Bean
    ItemWriter<KpiDaily> kpiWriter(KpiRepository repository) {
        return chunk -> chunk.forEach(repository::upsert);
    }
}
