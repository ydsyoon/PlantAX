package com.plantax.production.store;

import com.plantax.production.domain.TagMinute;
import java.time.Instant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class TagMinuteRepository {

    private static final String MERGE_SQL = """
            MERGE INTO TAG_MINUTE t
            USING (SELECT ? AS TAG, ? AS BUCKET_TS, ? AS AVG_VALUE, ? AS MIN_VALUE, ? AS MAX_VALUE, ? AS SAMPLE_COUNT FROM DUAL) s
            ON (t.TAG = s.TAG AND t.BUCKET_TS = s.BUCKET_TS)
            WHEN MATCHED THEN UPDATE SET t.AVG_VALUE = s.AVG_VALUE, t.MIN_VALUE = s.MIN_VALUE, t.MAX_VALUE = s.MAX_VALUE,
                t.SAMPLE_COUNT = s.SAMPLE_COUNT, t.RECEIVED_AT = ?
            WHEN NOT MATCHED THEN INSERT (TAG, BUCKET_TS, AVG_VALUE, MIN_VALUE, MAX_VALUE, SAMPLE_COUNT, RECEIVED_AT)
                VALUES (s.TAG, s.BUCKET_TS, s.AVG_VALUE, s.MIN_VALUE, s.MAX_VALUE, s.SAMPLE_COUNT, ?)
            """;

    private final JdbcTemplate jdbcTemplate;
    private final JdbcClient jdbcClient;

    public TagMinuteRepository(JdbcTemplate jdbcTemplate, JdbcClient jdbcClient) {
        this.jdbcTemplate = jdbcTemplate;
        this.jdbcClient = jdbcClient;
    }

    public void upsert(List<TagMinute> minutes) {
        if (minutes.isEmpty()) {
            return;
        }
        var now = UtcTimestamps.of(Instant.now());
        jdbcTemplate.batchUpdate(MERGE_SQL, minutes, 500, (ps, minute) -> {
            ps.setString(1, minute.tag());
            ps.setTimestamp(2, UtcTimestamps.of(minute.bucket()));
            ps.setDouble(3, minute.avg());
            ps.setDouble(4, minute.min());
            ps.setDouble(5, minute.max());
            ps.setLong(6, minute.count());
            ps.setTimestamp(7, now);
            ps.setTimestamp(8, now);
        });
    }

    public List<TagMinute> findBetween(Instant from, Instant to) {
        return jdbcClient.sql("""
                        SELECT TAG, BUCKET_TS, AVG_VALUE, MIN_VALUE, MAX_VALUE, SAMPLE_COUNT FROM TAG_MINUTE
                        WHERE BUCKET_TS >= :from AND BUCKET_TS < :to ORDER BY BUCKET_TS, TAG
                        """)
                .param("from", UtcTimestamps.of(from))
                .param("to", UtcTimestamps.of(to))
                .query((rs, n) -> new TagMinute(rs.getString("TAG"), UtcTimestamps.toInstant(rs.getTimestamp("BUCKET_TS")),
                        rs.getDouble("AVG_VALUE"), rs.getDouble("MIN_VALUE"), rs.getDouble("MAX_VALUE"), rs.getLong("SAMPLE_COUNT")))
                .list();
    }

    public int deleteOlderThan(Instant cutoff) {
        return jdbcClient.sql("DELETE FROM TAG_MINUTE WHERE BUCKET_TS < :cutoff")
                .param("cutoff", UtcTimestamps.of(cutoff))
                .update();
    }
}
