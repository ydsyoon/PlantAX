package com.plantax.batch.job;

import com.plantax.batch.kpi.KpiRepository;
import com.plantax.batch.support.PlantClock;
import java.sql.Types;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Component
public class RetentionTasks {

    private static final Logger log = LoggerFactory.getLogger(RetentionTasks.class);

    private final JdbcClient jdbc;
    private final KpiRepository kpis;
    private final RestClient historian;
    private final JsonMapper json;
    private final Clock clock;
    private final int metadataDays;
    private final int kpiDays;
    private final int qualityDays;

    public RetentionTasks(JdbcClient jdbc, KpiRepository kpis, @Qualifier("historianClient") RestClient historian, JsonMapper json, Clock clock,
            @Value("${plantax.batch.retention.metadata-days:90}") int metadataDays,
            @Value("${plantax.batch.retention.kpi-days:730}") int kpiDays,
            @Value("${plantax.batch.retention.quality-days:90}") int qualityDays) {
        this.jdbc = jdbc;
        this.kpis = kpis;
        this.historian = historian;
        this.json = json;
        this.clock = clock;
        this.metadataDays = metadataDays;
        this.kpiDays = kpiDays;
        this.qualityDays = qualityDays;
    }

    public int recordHistorianQuality() {
        Instant to = clock.instant();
        Instant from = to.minus(Duration.ofHours(24));
        String status = "OK";
        String message = null;
        Long rows = null;
        Integer tags = null;
        Integer gaps = null;
        try {
            String body = historian.get()
                    .uri("/api/historian/stats?from={from}&to={to}", from.toEpochMilli(), to.toEpochMilli())
                    .retrieve()
                    .body(String.class);
            JsonNode stats = json.readTree(body == null ? "{}" : body);
            rows = stats.path("rows").isNumber() ? stats.path("rows").asLong() : null;
            tags = stats.path("tags").isNumber() ? stats.path("tags").asInt() : null;
            gaps = stats.path("gapsOver5s").isNumber() ? stats.path("gapsOver5s").asInt() : null;
        } catch (RuntimeException unavailable) {
            log.warn("historian stats unavailable: {}", unavailable.getMessage());
            status = "UNAVAILABLE";
            message = abbreviate(String.valueOf(unavailable.getMessage()));
        }
        return jdbc.sql("""
                INSERT INTO HISTORIAN_QUALITY (CHECKED_AT, WINDOW_FROM, WINDOW_TO, ROWS_COUNT, TAGS, GAPS_OVER_5S, STATUS, MESSAGE)
                VALUES (:checkedAt, :fromTs, :toTs, :rowsCount, :tags, :gaps, :status, :message)
                """)
                .param("checkedAt", utc(to), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("fromTs", utc(from), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("toTs", utc(to), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("rowsCount", rows, Types.NUMERIC)
                .param("tags", tags, Types.NUMERIC)
                .param("gaps", gaps, Types.NUMERIC)
                .param("status", status, Types.VARCHAR)
                .param("message", message, Types.VARCHAR)
                .update();
    }

    public int purge(Long currentExecutionId) {
        LocalDateTime metadataCutoff = LocalDateTime.ofInstant(clock.instant(), java.time.ZoneId.systemDefault()).minusDays(metadataDays);
        long current = currentExecutionId == null ? -1L : currentExecutionId;
        int purged = 0;
        String executions = "SELECT JOB_EXECUTION_ID FROM BATCH_JOB_EXECUTION WHERE CREATE_TIME < :cutoff AND JOB_EXECUTION_ID <> :current";
        String steps = "SELECT STEP_EXECUTION_ID FROM BATCH_STEP_EXECUTION WHERE JOB_EXECUTION_ID IN (" + executions + ")";
        purged += metadata("DELETE FROM BATCH_STEP_EXECUTION_CONTEXT WHERE STEP_EXECUTION_ID IN (" + steps + ")", metadataCutoff, current);
        purged += metadata("DELETE FROM BATCH_STEP_EXECUTION WHERE JOB_EXECUTION_ID IN (" + executions + ")", metadataCutoff, current);
        purged += metadata("DELETE FROM BATCH_JOB_EXECUTION_CONTEXT WHERE JOB_EXECUTION_ID IN (" + executions + ")", metadataCutoff, current);
        purged += metadata("DELETE FROM BATCH_JOB_EXECUTION_PARAMS WHERE JOB_EXECUTION_ID IN (" + executions + ")", metadataCutoff, current);
        purged += metadata("DELETE FROM BATCH_JOB_EXECUTION WHERE CREATE_TIME < :cutoff AND JOB_EXECUTION_ID <> :current", metadataCutoff, current);
        purged += jdbc.sql("DELETE FROM BATCH_JOB_INSTANCE i WHERE NOT EXISTS (SELECT 1 FROM BATCH_JOB_EXECUTION e WHERE e.JOB_INSTANCE_ID = i.JOB_INSTANCE_ID)")
                .update();
        LocalDate today = LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE));
        purged += kpis.deleteBefore(today.minusDays(kpiDays));
        purged += jdbc.sql("DELETE FROM HISTORIAN_QUALITY WHERE CHECKED_AT < :cutoff")
                .param("cutoff", utc(clock.instant().minus(Duration.ofDays(qualityDays))), Types.TIMESTAMP_WITH_TIMEZONE)
                .update();
        log.info("retention purged {} rows (metadata > {}d, kpi > {}d, quality > {}d)", purged, metadataDays, kpiDays, qualityDays);
        return purged;
    }

    private int metadata(String sql, LocalDateTime cutoff, long current) {
        return jdbc.sql(sql).param("cutoff", cutoff, Types.TIMESTAMP).param("current", current).update();
    }

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    private static String abbreviate(String message) {
        return message.length() <= 1000 ? message : message.substring(0, 1000);
    }
}
