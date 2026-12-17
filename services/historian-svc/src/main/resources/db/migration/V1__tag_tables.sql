CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE tag_meta (
    tag         text PRIMARY KEY,
    unit        text,
    equipment   text,
    description text,
    lo          double precision,
    hi          double precision
);

CREATE TABLE tag_value (
    ts      timestamptz      NOT NULL,
    tag     text             NOT NULL,
    value   double precision NOT NULL,
    quality smallint         NOT NULL DEFAULT 192
);

SELECT create_hypertable('tag_value', by_range('ts', INTERVAL '1 day'));

CREATE UNIQUE INDEX tag_value_tag_ts_uidx ON tag_value (tag, ts DESC);

CREATE TABLE plant_event_log (
    ts        timestamptz NOT NULL,
    kind      text        NOT NULL,
    topic     text        NOT NULL,
    event_key text,
    payload   jsonb       NOT NULL
);

SELECT create_hypertable('plant_event_log', by_range('ts', INTERVAL '7 days'));

CREATE INDEX plant_event_log_kind_ts_idx ON plant_event_log (kind, ts DESC);
