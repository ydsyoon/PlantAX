package com.plantax.asset.support;

import java.time.Clock;
import java.time.LocalDate;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class DocumentNumberGenerator {

    private final JdbcClient jdbc;
    private final Clock clock;

    public DocumentNumberGenerator(JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    @Transactional
    public String next(String prefix) {
        int year = LocalDate.now(clock.withZone(PlantClock.PLANT_ZONE)).getYear();
        if (increment(prefix, year) == 0) {
            try {
                jdbc.sql("INSERT INTO DOC_COUNTER (PREFIX, YEAR_NO, LAST_NO) VALUES (:prefix, :year, 0)")
                        .param("prefix", prefix).param("year", year).update();
            } catch (DuplicateKeyException createdConcurrently) {
                increment(prefix, year);
                return format(prefix, year);
            }
            increment(prefix, year);
        }
        return format(prefix, year);
    }

    private String format(String prefix, int year) {
        long number = jdbc.sql("SELECT LAST_NO FROM DOC_COUNTER WHERE PREFIX = :prefix AND YEAR_NO = :year")
                .param("prefix", prefix).param("year", year).query(Long.class).single();
        return "%s-%d-%04d".formatted(prefix, year, number);
    }

    private int increment(String prefix, int year) {
        return jdbc.sql("UPDATE DOC_COUNTER SET LAST_NO = LAST_NO + 1 WHERE PREFIX = :prefix AND YEAR_NO = :year")
                .param("prefix", prefix).param("year", year).update();
    }
}
