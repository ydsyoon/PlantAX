ALTER TABLE tag_value SET (
    timescaledb.enable_columnstore = true,
    timescaledb.segmentby = 'tag',
    timescaledb.orderby = 'ts DESC'
);

CALL add_columnstore_policy('tag_value', after => INTERVAL '7 days');

SELECT add_retention_policy('tag_value', drop_after => INTERVAL '30 days');

SELECT add_retention_policy('plant_event_log', drop_after => INTERVAL '90 days');
