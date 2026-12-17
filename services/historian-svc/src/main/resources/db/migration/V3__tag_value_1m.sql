CREATE MATERIALIZED VIEW tag_value_1m
WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
SELECT time_bucket(INTERVAL '1 minute', ts) AS bucket,
       tag,
       avg(value)  AS avg_value,
       min(value)  AS min_value,
       max(value)  AS max_value,
       count(*)    AS sample_count
FROM tag_value
GROUP BY time_bucket(INTERVAL '1 minute', ts), tag
WITH NO DATA;

SELECT add_continuous_aggregate_policy('tag_value_1m',
    start_offset => INTERVAL '3 days',
    end_offset => INTERVAL '1 minute',
    schedule_interval => INTERVAL '1 minute');

SELECT add_retention_policy('tag_value_1m', drop_after => INTERVAL '1 year');
