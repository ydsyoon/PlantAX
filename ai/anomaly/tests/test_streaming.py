import json

from plantax_ai_common.synthetic import frame_to_snapshots, simulate_pump, snapshot_to_sparkplug
from plantax_ai_common.tags import PUMP_TAGS

TOPIC = "spBv1.0/ULSAN/DDATA/edge-01/CDU"
EVENT_KEYS = {"eventId", "ts", "simClockH", "equipmentId", "score", "threshold", "severity", "rulHours", "contributions", "modelVersion"}


def stream(service, frame, clock, start_ts=1_765_000_000_000, historical=False, tags=PUMP_TAGS + ("P-101.DISCH_PRESS",)):
    events = []
    for index, snapshot in enumerate(frame_to_snapshots(frame, tags, start_ts)):
        clock.now += 1.0
        payload = json.dumps(snapshot_to_sparkplug(snapshot, index, historical)).encode()
        event = service.ingest_record(TOPIC, payload)
        if event is not None:
            events.append(event)
    return events


def test_publishing_rules_over_degradation_and_repair(service, clock):
    service.clock = clock
    degradation = simulate_pump(56.0, seed=21, degradation_start_h=6.0)
    events = stream(service, degradation, clock)
    severities = [event["severity"] for event in events]
    assert severities[0] == "WARNING"
    assert "CRITICAL" in severities
    first = events[0]
    assert set(first) == EVENT_KEYS
    assert first["equipmentId"] == "P-101"
    assert first["threshold"] == 0.6
    assert first["modelVersion"] == "pump-anomaly@1"
    assert 24.0 <= 56.0 - first["simClockH"] <= 36.0
    assert first["rulHours"] is not None and 20.0 <= first["rulHours"] <= 40.0
    assert abs(sum(item["value"] for item in first["contributions"]) - 1.0) < 1e-6
    assert [item["tag"] for item in first["contributions"]][0] == "P-101.VIB"
    warning_events = [event for event in events if event["severity"] == "WARNING"]
    warning_hours = [event["simClockH"] for event in warning_events]
    spacing_minutes = [(later - earlier) * 60 for earlier, later in zip(warning_hours, warning_hours[1:])]
    assert all(29.0 <= gap <= 31.0 for gap in spacing_minutes)
    repaired = simulate_pump(3.0, seed=22, start_sim_h=56.1)
    recovery = stream(service, repaired, clock, start_ts=1_765_100_000_000)
    recovery_severities = [event["severity"] for event in recovery]
    assert recovery_severities[-1] == "NORMAL"
    assert recovery_severities.count("NORMAL") == 1
    assert all(event["simClockH"] <= 56.1 + service.model.window / 60.0 for event in recovery)
    assert service.latest_scores()[0]["severity"] == "NORMAL"


def test_no_events_on_normal_stream_and_history(service, clock):
    service.clock = clock
    events = stream(service, simulate_pump(6.0, seed=23, flow_profile="bypass"), clock)
    assert events == []
    history = service.score_history("P-101", 50)
    assert len(history) == 50
    assert set(history[-1]) == {"equipmentId", "score", "severity", "rulHours", "contributions", "ts", "simClockH"}
    assert history[0]["simClockH"] < history[-1]["simClockH"]


def test_historical_replay_is_scored_but_not_published(service, clock):
    service.clock = clock
    events = stream(service, simulate_pump(40.0, seed=24, degradation_start_h=0.0), clock, historical=True)
    assert events == []
    assert service.latest_scores()[0]["severity"] in {"WARNING", "CRITICAL"}


def test_node_birth_and_death_are_ignored(service):
    assert service.ingest_record("spBv1.0/ULSAN/NBIRTH/edge-01", b'{"timestamp":1,"metrics":[{"name":"bdSeq","value":1}]}') is None
    assert service.ingest_record("spBv1.0/ULSAN/NDEATH/edge-01", b'{"timestamp":2,"metrics":[{"name":"bdSeq","value":1}]}') is None
    assert service.cache.values() == {}
