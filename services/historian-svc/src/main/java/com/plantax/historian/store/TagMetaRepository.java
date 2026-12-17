package com.plantax.historian.store;

import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public class TagMetaRepository {

    private final JdbcClient jdbcClient;

    public TagMetaRepository(JdbcClient jdbcClient) {
        this.jdbcClient = jdbcClient;
    }

    public List<TagMeta> findAll() {
        return jdbcClient.sql("SELECT tag, unit, equipment, description, lo, hi FROM tag_meta ORDER BY tag")
                .query((rs, n) -> new TagMeta(rs.getString("tag"), rs.getString("unit"), rs.getString("equipment"),
                        rs.getString("description"), rs.getObject("lo", Double.class), rs.getObject("hi", Double.class)))
                .list();
    }

    @Transactional
    public void upsertAll(List<TagMeta> metas) {
        metas.forEach(meta -> write(meta, """
                INSERT INTO tag_meta (tag, unit, equipment, description, lo, hi)
                VALUES (:tag, :unit, :equipment, :description, :lo, :hi)
                ON CONFLICT (tag) DO UPDATE SET unit = EXCLUDED.unit, equipment = EXCLUDED.equipment,
                    description = EXCLUDED.description, lo = EXCLUDED.lo, hi = EXCLUDED.hi
                """));
    }

    @Transactional
    public void insertMissing(List<TagMeta> metas) {
        metas.forEach(meta -> write(meta, """
                INSERT INTO tag_meta (tag, unit, equipment, description, lo, hi)
                VALUES (:tag, :unit, :equipment, :description, :lo, :hi)
                ON CONFLICT (tag) DO NOTHING
                """));
    }

    private void write(TagMeta meta, String sql) {
        jdbcClient.sql(sql)
                .param("tag", meta.name())
                .param("unit", meta.unit())
                .param("equipment", meta.equipment())
                .param("description", meta.description())
                .param("lo", meta.lo())
                .param("hi", meta.hi())
                .update();
    }
}
