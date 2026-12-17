import json

from plantax_ai_common.sparkplug import TagCache, message_type_from_topic, parse_sparkplug


def ddata(ts, metrics, historical=False, sim_clock_h=1.0):
    document = {
        "timestamp": ts,
        "seq": 3,
        "site": "ULSAN",
        "edge": "edge-01",
        "device": "CDU",
        "simClockH": sim_clock_h,
        "metrics": [{"name": name, "timestamp": ts, "dataType": "Double", "value": value, "quality": "GOOD"} for name, value in metrics.items()],
    }
    if historical:
        document["historical"] = True
    return json.dumps(document).encode()


def test_topic_types():
    assert message_type_from_topic("spBv1.0/ULSAN/DDATA/edge-01/CDU") == "DDATA"
    assert message_type_from_topic("spBv1.0/ULSAN/NBIRTH/edge-01") == "NBIRTH"
    assert message_type_from_topic("plantax/gas/GD-101/H2S") is None
    assert message_type_from_topic(None) is None


def test_parse_ddata_fields():
    message = parse_sparkplug(ddata(1765000000000, {"P-101.VIB": 2.03}, sim_clock_h=12.5), "spBv1.0/ULSAN/DDATA/edge-01/CDU")
    assert message.message_type == "DDATA"
    assert message.sim_clock_h == 12.5
    assert message.seq == 3
    assert message.metrics[0].name == "P-101.VIB"
    assert message.metrics[0].value == 2.03
    assert not message.historical


def test_cache_forward_fills_changed_metrics_only():
    cache = TagCache()
    cache.apply(parse_sparkplug(ddata(1000, {"P-101.VIB": 2.0, "P-101.BRG_TEMP": 65.0}), "spBv1.0/ULSAN/DBIRTH/edge-01/CDU"))
    cache.apply(parse_sparkplug(ddata(2000, {"P-101.VIB": 2.1}), "spBv1.0/ULSAN/DDATA/edge-01/CDU"))
    assert cache.values() == {"P-101.VIB": 2.1, "P-101.BRG_TEMP": 65.0}
    assert cache.timestamp == 2000


def test_node_messages_are_ignored():
    cache = TagCache()
    nbirth = json.dumps({"timestamp": 1, "metrics": [{"name": "bdSeq", "value": 0}, {"name": "Node Control/Rebirth", "value": False}]})
    ndeath = json.dumps({"timestamp": 2, "metrics": [{"name": "bdSeq", "value": 0}]})
    assert cache.apply(parse_sparkplug(nbirth, "spBv1.0/ULSAN/NBIRTH/edge-01")) == []
    assert cache.apply(parse_sparkplug(ndeath, "spBv1.0/ULSAN/NDEATH/edge-01")) == []
    assert cache.apply(parse_sparkplug(nbirth)) == []
    assert cache.values() == {}


def test_historical_does_not_overwrite_newer_values():
    cache = TagCache()
    cache.apply(parse_sparkplug(ddata(5000, {"P-101.VIB": 3.0}), "spBv1.0/ULSAN/DDATA/edge-01/CDU"))
    replay = parse_sparkplug(ddata(4000, {"P-101.VIB": 2.0}, historical=True), "spBv1.0/ULSAN/DDATA/edge-01/CDU")
    assert replay.historical
    assert replay.metrics[0].historical
    assert cache.apply(replay) == []
    assert cache.get("P-101.VIB") == 3.0


def test_bad_quality_and_garbage_are_skipped():
    cache = TagCache()
    document = {"timestamp": 1, "device": "CDU", "metrics": [{"name": "P-101.VIB", "value": 9.9, "quality": "BAD"}, {"name": "X", "value": "abc"}]}
    assert cache.apply(parse_sparkplug(document, "spBv1.0/ULSAN/DDATA/edge-01/CDU")) == []
    assert parse_sparkplug(b"not json") is None
    assert parse_sparkplug(b"[1,2]") is None


def test_snapshot_applies_to_cache():
    cache = TagCache()
    updated = cache.apply_snapshot({"ts": 10, "simClockH": 2.0, "values": {"H-101.O2": 4.0, "GD-101.H2S": 0.1}})
    assert set(updated) == {"H-101.O2", "GD-101.H2S"}
    assert cache.sim_clock_h == 2.0
