package com.plantax.historian.store;

import com.plantax.historian.ingest.TagSample;
import java.sql.Array;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
public class TagValueRepository {

    private static final String INSERT_SQL = """
            INSERT INTO tag_value (ts, tag, value, quality)
            SELECT timestamptz 'epoch' + u.t * INTERVAL '1 millisecond', u.tag, u.v, u.q
            FROM unnest(?::bigint[], ?::text[], ?::float8[], ?::int2[]) AS u(t, tag, v, q)
            ON CONFLICT (tag, ts) DO NOTHING
            """;

    private final JdbcTemplate jdbcTemplate;
    private final JdbcClient jdbcClient;

    public TagValueRepository(JdbcTemplate jdbcTemplate, JdbcClient jdbcClient) {
        this.jdbcTemplate = jdbcTemplate;
        this.jdbcClient = jdbcClient;
    }

    public int insert(List<TagSample> samples) {
        if (samples.isEmpty()) {
            return 0;
        }
        int size = samples.size();
        Long[] ts = new Long[size];
        String[] tags = new String[size];
        Double[] values = new Double[size];
        Short[] qualities = new Short[size];
        for (int i = 0; i < size; i++) {
            TagSample sample = samples.get(i);
            ts[i] = sample.ts();
            tags[i] = sample.tag();
            values[i] = sample.value();
            qualities[i] = sample.quality();
        }
        Integer inserted = jdbcTemplate.execute((ConnectionCallback<Integer>) connection -> {
            try (PreparedStatement statement = connection.prepareStatement(INSERT_SQL)) {
                statement.setArray(1, array(connection, "bigint", ts));
                statement.setArray(2, array(connection, "text", tags));
                statement.setArray(3, array(connection, "float8", values));
                statement.setArray(4, array(connection, "int2", qualities));
                return statement.executeUpdate();
            }
        });
        return inserted == null ? 0 : inserted;
    }

    public Map<String, List<List<Number>>> series(List<String> tags, Instant from, Instant to, SeriesBucket bucket, int maxPointsPerTag) {
        Map<String, List<List<Number>>> result = new LinkedHashMap<>();
        tags.forEach(tag -> result.put(tag, new ArrayList<>()));
        String sql = switch (bucket) {
            case RAW -> """
                    SELECT tag, ts AS t, value AS v FROM tag_value
                    WHERE tag = ANY(?) AND ts >= ? AND ts < ?
                    ORDER BY tag, ts
                    """;
            case TEN_SECONDS -> """
                    SELECT tag, time_bucket(INTERVAL '10 seconds', ts) AS t, avg(value) AS v FROM tag_value
                    WHERE tag = ANY(?) AND ts >= ? AND ts < ?
                    GROUP BY tag, t ORDER BY tag, t
                    """;
            case ONE_MINUTE -> """
                    SELECT tag, bucket AS t, avg_value AS v FROM tag_value_1m
                    WHERE tag = ANY(?) AND bucket >= ? AND bucket < ?
                    ORDER BY tag, t
                    """;
            case ONE_HOUR -> """
                    SELECT tag, time_bucket(INTERVAL '1 hour', bucket) AS t,
                           sum(avg_value * sample_count) / NULLIF(sum(sample_count), 0) AS v
                    FROM tag_value_1m
                    WHERE tag = ANY(?) AND bucket >= ? AND bucket < ?
                    GROUP BY tag, t ORDER BY tag, t
                    """;
        };
        jdbcTemplate.execute((ConnectionCallback<Void>) connection -> {
            try (PreparedStatement statement = connection.prepareStatement(sql)) {
                statement.setArray(1, array(connection, "text", tags.toArray(String[]::new)));
                statement.setObject(2, from.atOffset(ZoneOffset.UTC));
                statement.setObject(3, to.atOffset(ZoneOffset.UTC));
                try (var rs = statement.executeQuery()) {
                    while (rs.next()) {
                        List<List<Number>> points = result.get(rs.getString("tag"));
                        if (points == null || points.size() >= maxPointsPerTag) {
                            continue;
                        }
                        double value = rs.getDouble("v");
                        if (rs.wasNull()) {
                            continue;
                        }
                        long t = rs.getObject("t", OffsetDateTime.class).toInstant().toEpochMilli();
                        points.add(List.of(t, value));
                    }
                }
            }
            return null;
        });
        return result;
    }

    public SeriesStats stats(Instant from, Instant to) {
        OffsetDateTime fromTs = from.atOffset(ZoneOffset.UTC);
        OffsetDateTime toTs = to.atOffset(ZoneOffset.UTC);
        SeriesStats base = jdbcClient.sql("""
                        SELECT count(*) AS row_count, count(DISTINCT tag) AS tag_count, min(ts) AS first_ts, max(ts) AS last_ts
                        FROM tag_value WHERE ts >= :from AND ts < :to
                        """)
                .param("from", fromTs)
                .param("to", toTs)
                .query((rs, n) -> new SeriesStats(
                        rs.getLong("row_count"),
                        rs.getLong("tag_count"),
                        epochMillis(rs.getObject("first_ts", OffsetDateTime.class)),
                        epochMillis(rs.getObject("last_ts", OffsetDateTime.class)),
                        0))
                .single();
        Long gaps = jdbcClient.sql("""
                        SELECT count(*) FROM (
                            SELECT ts - lag(ts) OVER (PARTITION BY tag ORDER BY ts) AS gap
                            FROM tag_value WHERE ts >= :from AND ts < :to
                        ) g WHERE g.gap > INTERVAL '5 seconds'
                        """)
                .param("from", fromTs)
                .param("to", toTs)
                .query(Long.class)
                .single();
        return new SeriesStats(base.rows(), base.tags(), base.firstTs(), base.lastTs(), gaps == null ? 0 : gaps);
    }

    public List<TagMinuteAggregate> minuteAggregates(Instant bucketStart) {
        OffsetDateTime start = bucketStart.atOffset(ZoneOffset.UTC);
        return jdbcClient.sql("""
                        SELECT tag, avg(value) AS avg_value, min(value) AS min_value, max(value) AS max_value, count(*) AS sample_count
                        FROM tag_value WHERE ts >= :start AND ts < :end
                        GROUP BY tag ORDER BY tag
                        """)
                .param("start", start)
                .param("end", start.plusMinutes(1))
                .query((rs, n) -> new TagMinuteAggregate(rs.getString("tag"), bucketStart.toEpochMilli(),
                        rs.getDouble("avg_value"), rs.getDouble("min_value"), rs.getDouble("max_value"), rs.getLong("sample_count")))
                .list();
    }

    public List<TagSample> latestPerTag(Instant since) {
        return jdbcClient.sql("""
                        SELECT DISTINCT ON (tag) tag, ts, value, quality
                        FROM tag_value WHERE ts >= :since
                        ORDER BY tag, ts DESC
                        """)
                .param("since", since.atOffset(ZoneOffset.UTC))
                .query((rs, n) -> new TagSample(rs.getString("tag"),
                        rs.getObject("ts", OffsetDateTime.class).toInstant().toEpochMilli(),
                        rs.getDouble("value"), rs.getShort("quality")))
                .list();
    }

    private static Long epochMillis(OffsetDateTime value) {
        return value == null ? null : value.toInstant().toEpochMilli();
    }

    private static Array array(Connection connection, String type, Object[] values) throws java.sql.SQLException {
        return connection.createArrayOf(type, values);
    }
}
