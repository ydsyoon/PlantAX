package com.plantax.production.store;

import com.plantax.production.domain.Product;
import com.plantax.production.domain.ProductionFigures;
import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumMap;
import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class ResultRepository {

    private static final String FIGURE_COLUMNS = "CRUDE_T, LPG_T, NAPHTHA_T, KEROSENE_T, DIESEL_T, RESIDUE_T, FUEL_T";

    private static final String MERGE_HOURLY = """
            MERGE INTO PRODUCTION_RESULT_HOURLY t
            USING (SELECT :hour AS HOUR_TS FROM DUAL) s ON (t.HOUR_TS = s.HOUR_TS)
            WHEN MATCHED THEN UPDATE SET CRUDE_T = :crude, LPG_T = :lpg, NAPHTHA_T = :naphtha, KEROSENE_T = :kerosene,
                DIESEL_T = :diesel, RESIDUE_T = :residue, FUEL_T = :fuel, MINUTES = :span, OUT_T = :outT,
                IMBALANCE_PCT = :imbalance, BALANCE_ALARM = :alarm, SOURCE = :source, UPDATED_AT = :now
            WHEN NOT MATCHED THEN INSERT (HOUR_TS, CRUDE_T, LPG_T, NAPHTHA_T, KEROSENE_T, DIESEL_T, RESIDUE_T, FUEL_T, MINUTES,
                OUT_T, IMBALANCE_PCT, BALANCE_ALARM, SOURCE, CREATED_BY, CREATED_AT, UPDATED_AT)
                VALUES (:hour, :crude, :lpg, :naphtha, :kerosene, :diesel, :residue, :fuel, :span,
                :outT, :imbalance, :alarm, :source, :createdBy, :now, :now)
            """;

    private static final String MERGE_DAILY = """
            MERGE INTO PRODUCTION_RESULT_DAILY t
            USING (SELECT :resultDate AS RESULT_DATE FROM DUAL) s ON (t.RESULT_DATE = s.RESULT_DATE)
            WHEN MATCHED THEN UPDATE SET CRUDE_T = :crude, LPG_T = :lpg, NAPHTHA_T = :naphtha, KEROSENE_T = :kerosene,
                DIESEL_T = :diesel, RESIDUE_T = :residue, FUEL_T = :fuel, HOURS = :span, OUT_T = :outT,
                IMBALANCE_PCT = :imbalance, BALANCE_ALARM = :alarm, SOURCE = :source, UPDATED_AT = :now
            WHEN NOT MATCHED THEN INSERT (RESULT_DATE, CRUDE_T, LPG_T, NAPHTHA_T, KEROSENE_T, DIESEL_T, RESIDUE_T, FUEL_T, HOURS,
                OUT_T, IMBALANCE_PCT, BALANCE_ALARM, SOURCE, CREATED_BY, CREATED_AT, UPDATED_AT)
                VALUES (:resultDate, :crude, :lpg, :naphtha, :kerosene, :diesel, :residue, :fuel, :span,
                :outT, :imbalance, :alarm, :source, :createdBy, :now, :now)
            """;

    private final JdbcClient jdbcClient;

    public ResultRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public void upsertHourly(HourlyResult result, double thresholdPct, String createdBy) {
        bindFigures(jdbcClient.sql(MERGE_HOURLY), result.figures(), thresholdPct)
                .param("hour", UtcTimestamps.of(result.hour()))
                .param("span", result.minutes())
                .param("source", result.source().name())
                .param("createdBy", createdBy)
                .param("now", UtcTimestamps.of(Instant.now()))
                .update();
    }

    public void upsertDaily(DailyResult result, double thresholdPct, String createdBy) {
        bindFigures(jdbcClient.sql(MERGE_DAILY), result.figures(), thresholdPct)
                .param("resultDate", Date.valueOf(result.date()))
                .param("span", result.hours())
                .param("source", result.source().name())
                .param("createdBy", createdBy)
                .param("now", UtcTimestamps.of(Instant.now()))
                .update();
    }

    public List<HourlyResult> findHourly(Instant fromInclusive, Instant toExclusive) {
        return jdbcClient.sql("SELECT HOUR_TS, " + FIGURE_COLUMNS + ", MINUTES, SOURCE FROM PRODUCTION_RESULT_HOURLY "
                        + "WHERE HOUR_TS >= :from AND HOUR_TS < :to ORDER BY HOUR_TS")
                .param("from", UtcTimestamps.of(fromInclusive))
                .param("to", UtcTimestamps.of(toExclusive))
                .query((rs, n) -> new HourlyResult(UtcTimestamps.toInstant(rs.getTimestamp("HOUR_TS")), figures(rs),
                        rs.getInt("MINUTES"), ResultSource.valueOf(rs.getString("SOURCE"))))
                .list();
    }

    public List<DailyResult> findDaily(LocalDate fromInclusive, LocalDate toInclusive) {
        return jdbcClient.sql("SELECT RESULT_DATE, " + FIGURE_COLUMNS + ", HOURS, SOURCE FROM PRODUCTION_RESULT_DAILY "
                        + "WHERE RESULT_DATE >= :from AND RESULT_DATE <= :to ORDER BY RESULT_DATE")
                .param("from", Date.valueOf(fromInclusive))
                .param("to", Date.valueOf(toInclusive))
                .query((rs, n) -> new DailyResult(rs.getDate("RESULT_DATE").toLocalDate(), figures(rs), rs.getInt("HOURS"),
                        ResultSource.valueOf(rs.getString("SOURCE"))))
                .list();
    }

    public Optional<DailyResult> findDaily(LocalDate date) {
        return findDaily(date, date).stream().findFirst();
    }

    public long countHourly() {
        return jdbcClient.sql("SELECT COUNT(*) FROM PRODUCTION_RESULT_HOURLY").query(Long.class).single();
    }

    public long countDaily() {
        return jdbcClient.sql("SELECT COUNT(*) FROM PRODUCTION_RESULT_DAILY").query(Long.class).single();
    }

    private static JdbcClient.StatementSpec bindFigures(JdbcClient.StatementSpec spec, ProductionFigures figures, double thresholdPct) {
        return spec.param("crude", figures.crudeT())
                .param("lpg", figures.productT(Product.LPG))
                .param("naphtha", figures.productT(Product.NAPHTHA))
                .param("kerosene", figures.productT(Product.KEROSENE))
                .param("diesel", figures.productT(Product.DIESEL))
                .param("residue", figures.productT(Product.RESIDUE))
                .param("fuel", figures.fuelT())
                .param("outT", figures.outT())
                .param("imbalance", figures.imbalancePct())
                .param("alarm", figures.massBalanceAlarm(thresholdPct) ? 1 : 0);
    }

    private static ProductionFigures figures(ResultSet rs) throws SQLException {
        EnumMap<Product, Double> products = new EnumMap<>(Product.class);
        products.put(Product.LPG, rs.getDouble("LPG_T"));
        products.put(Product.NAPHTHA, rs.getDouble("NAPHTHA_T"));
        products.put(Product.KEROSENE, rs.getDouble("KEROSENE_T"));
        products.put(Product.DIESEL, rs.getDouble("DIESEL_T"));
        products.put(Product.RESIDUE, rs.getDouble("RESIDUE_T"));
        return new ProductionFigures(rs.getDouble("CRUDE_T"), products, rs.getDouble("FUEL_T"));
    }
}
