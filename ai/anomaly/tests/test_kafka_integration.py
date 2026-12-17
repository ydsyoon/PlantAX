import asyncio
import json
import os
import time
import uuid

import pytest
from fastapi.testclient import TestClient

from plantax_ai_common.mlflow_registry import ModelRegistry
from plantax_ai_common.settings import Settings
from plantax_ai_common.synthetic import frame_to_snapshots, simulate_pump, snapshot_to_sparkplug
from plantax_ai_common.tags import PUMP_TAGS
from plantax_anomaly.app import create_app
from plantax_anomaly.service import AnomalyService

BOOTSTRAP = os.environ.get("PLANTAX_KAFKA_TEST_BOOTSTRAP")

pytestmark = pytest.mark.skipif(not BOOTSTRAP, reason="PLANTAX_KAFKA_TEST_BOOTSTRAP not set")


async def ensure_topics():
    from aiokafka.admin import AIOKafkaAdminClient, NewTopic

    admin = AIOKafkaAdminClient(bootstrap_servers=BOOTSTRAP)
    await admin.start()
    try:
        existing = set(await admin.list_topics())
        missing = [NewTopic(name, 3, 1) for name in ("plant.tag.raw", "asset.anomaly") if name not in existing]
        if missing:
            await admin.create_topics(missing)
    finally:
        await admin.close()


async def produce(messages):
    from aiokafka import AIOKafkaProducer

    producer = AIOKafkaProducer(bootstrap_servers=BOOTSTRAP)
    await producer.start()
    try:
        for key, value in messages:
            await producer.send("plant.tag.raw", value, key=key)
        await producer.flush()
    finally:
        await producer.stop()


async def collect_events(timeout_s):
    from aiokafka import AIOKafkaConsumer

    consumer = AIOKafkaConsumer("asset.anomaly", bootstrap_servers=BOOTSTRAP, group_id=f"test-{uuid.uuid4()}", auto_offset_reset="earliest")
    await consumer.start()
    events = []
    deadline = time.monotonic() + timeout_s
    try:
        while time.monotonic() < deadline and not any(event[1]["severity"] == "WARNING" for event in events):
            batches = await consumer.getmany(timeout_ms=1000)
            for records in batches.values():
                events.extend((record.key.decode(), json.loads(record.value)) for record in records)
    finally:
        await consumer.stop()
    return events


def test_consume_plant_tag_raw_and_publish_asset_anomaly(tmp_path, trained):
    asyncio.run(ensure_topics())
    settings = Settings(
        kafka_bootstrap=BOOTSTRAP,
        kafka_enabled=True,
        sim_fallback_enabled=False,
        train_on_startup=False,
        model_dir=tmp_path / "models",
        mlflow_tracking_uri="sqlite:///" + (tmp_path / "mlflow.db").as_posix(),
        mlflow_local_dir=tmp_path / "mlruns",
    )
    service = AnomalyService(settings, registry=ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir))
    service.install_model(trained, 1)
    start_ts = int(time.time() * 1000)
    frame = simulate_pump(30.0, seed=55, degradation_start_h=0.0)
    messages = [(b"spBv1.0/ULSAN/NBIRTH/edge-01", json.dumps({"timestamp": start_ts, "metrics": [{"name": "bdSeq", "value": 0}]}).encode())]
    for index, snapshot in enumerate(frame_to_snapshots(frame, PUMP_TAGS, start_ts)):
        messages.append((b"spBv1.0/ULSAN/DDATA/edge-01/CDU", json.dumps(snapshot_to_sparkplug(snapshot, index)).encode()))
    with TestClient(create_app(settings, service)) as client:
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            kafka = client.get("/api/ai/anomaly/status").json()["kafka"]
            if kafka["consumer"]["connected"] and kafka["producer"]["connected"]:
                break
            time.sleep(0.5)
        assert kafka["consumer"]["connected"] and kafka["producer"]["connected"]
        time.sleep(5)
        asyncio.run(produce(messages))
        events = asyncio.run(collect_events(90))
        assert client.get("/api/ai/anomaly/scores/latest").json()[0]["severity"] in {"WARNING", "CRITICAL"}
    warnings = [(key, event) for key, event in events if event["severity"] == "WARNING"]
    assert warnings, events
    key, event = warnings[0]
    assert key == "P-101"
    assert event["modelVersion"] == "pump-anomaly@1"
    assert {"eventId", "ts", "simClockH", "equipmentId", "score", "threshold", "severity", "rulHours", "contributions", "modelVersion"} == set(event)
