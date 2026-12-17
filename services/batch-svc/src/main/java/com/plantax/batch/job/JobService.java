package com.plantax.batch.job;

import com.plantax.batch.support.PlantClock;
import com.plantax.common.web.ApiException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.batch.core.job.Job;
import org.springframework.batch.core.job.JobExecution;
import org.springframework.batch.core.job.parameters.JobParameters;
import org.springframework.batch.core.job.parameters.JobParametersBuilder;
import org.springframework.batch.core.launch.JobOperator;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

@Service
public class JobService {

    private final Map<String, Job> jobs;
    private final JobOperator operator;
    private final JdbcClient jdbc;
    private final Clock clock;

    public JobService(List<Job> jobs, JobOperator operator, JdbcClient jdbc, Clock clock) {
        Map<String, Job> byName = new LinkedHashMap<>();
        jobs.forEach(job -> byName.put(job.getName(), job));
        this.jobs = byName;
        this.operator = operator;
        this.jdbc = jdbc;
        this.clock = clock;
    }

    public List<String> jobNames() {
        return List.copyOf(jobs.keySet());
    }

    public JobExecutionView run(String jobName, String date, Integer days, String trigger) {
        Job job = jobs.get(jobName);
        if (job == null) {
            throw ApiException.notFound("Job", jobName);
        }
        JobParametersBuilder parameters = new JobParametersBuilder()
                .addLong("run.id", clock.millis())
                .addString("trigger", trigger, false);
        if (DailyKpiJobConfig.JOB_NAME.equals(jobName)) {
            LocalDate today = LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE));
            List<LocalDate> range = KpiDateRange.resolve(date, days == null ? null : days.toString(), today);
            parameters.addString("date", range.getLast().toString()).addString("days", Integer.toString(range.size()));
        }
        JobParameters jobParameters = parameters.toJobParameters();
        try {
            JobExecution execution = operator.start(job, jobParameters);
            return execution(execution.getId());
        } catch (Exception failure) {
            throw ApiException.conflict("JOB_START_FAILED", failure.getMessage());
        }
    }

    public List<JobExecutionView> executions(String jobName, int limit) {
        String filter = jobName == null || jobName.isBlank() ? "" : " WHERE i.JOB_NAME = :jobName";
        JdbcClient.StatementSpec spec = jdbc.sql(SELECT + filter + " ORDER BY e.JOB_EXECUTION_ID DESC FETCH FIRST :limit ROWS ONLY")
                .param("limit", Math.max(1, Math.min(limit, 500)));
        if (!filter.isEmpty()) {
            spec = spec.param("jobName", jobName);
        }
        List<JobExecutionView> views = spec.query(JobService::map).list();
        return views.stream().map(this::withParameters).toList();
    }

    public JobExecutionView execution(long executionId) {
        return jdbc.sql(SELECT + " WHERE e.JOB_EXECUTION_ID = :id")
                .param("id", executionId)
                .query(JobService::map)
                .optional()
                .map(this::withParameters)
                .orElseThrow(() -> ApiException.notFound("Job execution", executionId));
    }

    private static final String SELECT = """
            SELECT e.JOB_EXECUTION_ID, i.JOB_NAME, e.STATUS, e.EXIT_CODE, e.EXIT_MESSAGE, e.CREATE_TIME, e.START_TIME, e.END_TIME,
                   (SELECT COALESCE(SUM(s.READ_COUNT), 0) FROM BATCH_STEP_EXECUTION s WHERE s.JOB_EXECUTION_ID = e.JOB_EXECUTION_ID) AS READ_COUNT,
                   (SELECT COALESCE(SUM(s.WRITE_COUNT), 0) FROM BATCH_STEP_EXECUTION s WHERE s.JOB_EXECUTION_ID = e.JOB_EXECUTION_ID) AS WRITE_COUNT
            FROM BATCH_JOB_EXECUTION e JOIN BATCH_JOB_INSTANCE i ON i.JOB_INSTANCE_ID = e.JOB_INSTANCE_ID
            """;

    private JobExecutionView withParameters(JobExecutionView view) {
        Map<String, String> parameters = new LinkedHashMap<>();
        jdbc.sql("SELECT PARAMETER_NAME, PARAMETER_VALUE FROM BATCH_JOB_EXECUTION_PARAMS WHERE JOB_EXECUTION_ID = :id ORDER BY PARAMETER_NAME")
                .param("id", view.executionId())
                .query((rs, row) -> parameters.put(rs.getString(1), rs.getString(2)))
                .list();
        return view.withParameters(parameters);
    }

    private static JobExecutionView map(ResultSet rs, int row) throws SQLException {
        Instant start = instant(rs.getTimestamp("START_TIME"));
        Instant end = instant(rs.getTimestamp("END_TIME"));
        String exitMessage = rs.getString("EXIT_MESSAGE");
        return new JobExecutionView(
                rs.getLong("JOB_EXECUTION_ID"),
                rs.getString("JOB_NAME"),
                rs.getString("STATUS"),
                rs.getString("EXIT_CODE"),
                exitMessage == null || exitMessage.isBlank() ? null : exitMessage.length() > 500 ? exitMessage.substring(0, 500) : exitMessage,
                instant(rs.getTimestamp("CREATE_TIME")),
                start,
                end,
                start != null && end != null ? Duration.between(start, end).toMillis() : null,
                rs.getLong("READ_COUNT"),
                rs.getLong("WRITE_COUNT"),
                Map.of());
    }

    private static Instant instant(Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toLocalDateTime().atZone(java.time.ZoneId.systemDefault()).toInstant();
    }
}
