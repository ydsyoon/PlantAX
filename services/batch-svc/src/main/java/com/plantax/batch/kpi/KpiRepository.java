package com.plantax.batch.kpi;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class KpiRepository {

    private static final String COLUMNS = "KPI_DATE, CRUDE_FEED_T, NAPHTHA_YIELD_PCT, FUEL_INTENSITY, WO_OPENED, WO_CLOSED, PTW_ISSUED, "
            + "GAS_ALARMS, PPE_VIOLATIONS, INCIDENTS, REPORT_JSON, SOURCE, UNAVAILABLE_SOURCES";

    private final JdbcClient jdbc;

    public KpiRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public void upsert(KpiDaily kpi) {
        jdbc.sql("""
                MERGE INTO KPI_DAILY k
                USING (SELECT :kpiDate AS KPI_DATE FROM DUAL) s
                ON (k.KPI_DATE = s.KPI_DATE)
                WHEN MATCHED THEN UPDATE SET
                    CRUDE_FEED_T = COALESCE(:crude, k.CRUDE_FEED_T),
                    NAPHTHA_YIELD_PCT = COALESCE(:naphtha, k.NAPHTHA_YIELD_PCT),
                    FUEL_INTENSITY = COALESCE(:fuel, k.FUEL_INTENSITY),
                    WO_OPENED = COALESCE(:woOpened, k.WO_OPENED),
                    WO_CLOSED = COALESCE(:woClosed, k.WO_CLOSED),
                    PTW_ISSUED = COALESCE(:ptwIssued, k.PTW_ISSUED),
                    GAS_ALARMS = COALESCE(:gasAlarms, k.GAS_ALARMS),
                    PPE_VIOLATIONS = COALESCE(:ppe, k.PPE_VIOLATIONS),
                    INCIDENTS = COALESCE(:incidents, k.INCIDENTS),
                    REPORT_JSON = :report,
                    SOURCE = :source,
                    UNAVAILABLE_SOURCES = :unavailable,
                    UPDATED_AT = SYSTIMESTAMP
                WHEN NOT MATCHED THEN INSERT (KPI_DATE, CRUDE_FEED_T, NAPHTHA_YIELD_PCT, FUEL_INTENSITY, WO_OPENED, WO_CLOSED, PTW_ISSUED,
                    GAS_ALARMS, PPE_VIOLATIONS, INCIDENTS, REPORT_JSON, SOURCE, UNAVAILABLE_SOURCES, CREATED_AT, UPDATED_AT)
                VALUES (:kpiDate, :crude, :naphtha, :fuel, :woOpened, :woClosed, :ptwIssued, :gasAlarms, :ppe, :incidents, :report,
                    :source, :unavailable, SYSTIMESTAMP, SYSTIMESTAMP)
                """)
                .param("kpiDate", kpi.date(), Types.DATE)
                .param("crude", kpi.crudeFeedT(), Types.NUMERIC)
                .param("naphtha", kpi.naphthaYieldPct(), Types.NUMERIC)
                .param("fuel", kpi.fuelIntensity(), Types.NUMERIC)
                .param("woOpened", kpi.woOpened(), Types.NUMERIC)
                .param("woClosed", kpi.woClosed(), Types.NUMERIC)
                .param("ptwIssued", kpi.ptwIssued(), Types.NUMERIC)
                .param("gasAlarms", kpi.gasAlarms(), Types.NUMERIC)
                .param("ppe", kpi.ppeViolations(), Types.NUMERIC)
                .param("incidents", kpi.incidents(), Types.NUMERIC)
                .param("report", kpi.reportJson(), Types.CLOB)
                .param("source", kpi.source(), Types.VARCHAR)
                .param("unavailable", kpi.unavailableSources().isEmpty() ? null : String.join(",", kpi.unavailableSources()), Types.VARCHAR)
                .update();
    }

    public List<KpiDaily> findBetween(LocalDate fromInclusive, LocalDate toInclusive) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM KPI_DAILY WHERE KPI_DATE BETWEEN :fromDate AND :toDate ORDER BY KPI_DATE")
                .param("fromDate", fromInclusive, Types.DATE)
                .param("toDate", toInclusive, Types.DATE)
                .query(KpiRepository::map)
                .list();
    }

    public Optional<KpiDaily> find(LocalDate date) {
        return jdbc.sql("SELECT " + COLUMNS + " FROM KPI_DAILY WHERE KPI_DATE = :kpiDate")
                .param("kpiDate", date, Types.DATE)
                .query(KpiRepository::map)
                .optional();
    }

    public int deleteBefore(LocalDate cutoff) {
        return jdbc.sql("DELETE FROM KPI_DAILY WHERE KPI_DATE < :cutoff").param("cutoff", cutoff, Types.DATE).update();
    }

    private static KpiDaily map(ResultSet rs, int row) throws SQLException {
        String unavailable = rs.getString("UNAVAILABLE_SOURCES");
        return new KpiDaily(
                rs.getObject("KPI_DATE", java.time.LocalDateTime.class).toLocalDate(),
                nullableDouble(rs, "CRUDE_FEED_T"),
                nullableDouble(rs, "NAPHTHA_YIELD_PCT"),
                nullableDouble(rs, "FUEL_INTENSITY"),
                nullableInt(rs, "WO_OPENED"),
                nullableInt(rs, "WO_CLOSED"),
                nullableInt(rs, "PTW_ISSUED"),
                nullableInt(rs, "GAS_ALARMS"),
                nullableInt(rs, "PPE_VIOLATIONS"),
                nullableInt(rs, "INCIDENTS"),
                rs.getString("REPORT_JSON"),
                rs.getString("SOURCE"),
                unavailable == null ? List.of() : Arrays.asList(unavailable.split(",")));
    }

    private static Double nullableDouble(ResultSet rs, String column) throws SQLException {
        double value = rs.getDouble(column);
        return rs.wasNull() ? null : value;
    }

    private static Integer nullableInt(ResultSet rs, String column) throws SQLException {
        int value = rs.getInt(column);
        return rs.wasNull() ? null : value;
    }
}
