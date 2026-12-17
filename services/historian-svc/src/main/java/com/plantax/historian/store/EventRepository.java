package com.plantax.historian.store;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.json.JsonMapper;

@Repository
public class EventRepository {

    private final JdbcClient jdbcClient;
    private final JsonMapper jsonMapper;

    public EventRepository(JdbcClient jdbcClient, JsonMapper jsonMapper) {
        this.jdbcClient = jdbcClient;
        this.jsonMapper = jsonMapper;
    }

    public void insert(PlantEventRecord event, String topic, String key) {
        jdbcClient.sql("""
                        INSERT INTO plant_event_log (ts, kind, topic, event_key, payload)
                        VALUES (:ts, :kind, :topic, :key, CAST(:payload AS jsonb))
                        """)
                .param("ts", Instant.ofEpochMilli(event.ts()).atOffset(ZoneOffset.UTC))
                .param("kind", event.kind())
                .param("topic", topic)
                .param("key", key)
                .param("payload", jsonMapper.writeValueAsString(event.payload()))
                .update();
    }

    public List<PlantEventRecord> latest(int limit, String kind) {
        String filter = kind == null ? "" : "WHERE kind = :kind ";
        var spec = jdbcClient.sql("SELECT kind, ts, payload::text AS payload FROM plant_event_log " + filter + "ORDER BY ts DESC LIMIT :limit")
                .param("limit", limit);
        if (kind != null) {
            spec = spec.param("kind", kind);
        }
        return spec.query((rs, n) -> new PlantEventRecord(rs.getString("kind"),
                        rs.getObject("ts", OffsetDateTime.class).toInstant().toEpochMilli(),
                        jsonMapper.readTree(rs.getString("payload"))))
                .list();
    }
}
