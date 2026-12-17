import asyncio

from fastapi.testclient import TestClient

from plantax_ai_common.kafka_io import ExponentialBackoff, KafkaConsumerLoop, KafkaJsonProducer
from plantax_ai_common.mlflow_registry import ModelRegistry, model_version_label, parse_model_version_label
from plantax_ai_common.settings import Settings
from plantax_ai_common.web import ApiError, create_service_app


def test_settings_from_env(monkeypatch):
    monkeypatch.setenv("KAFKA_BOOTSTRAP", "localhost:29092")
    monkeypatch.setenv("PLANTAX_KAFKA_ENABLED", "false")
    monkeypatch.setenv("SIM_URL", "http://localhost:8100/")
    settings = Settings.from_env()
    assert settings.kafka_bootstrap == "localhost:29092"
    assert settings.kafka_enabled is False
    assert settings.sim_url == "http://localhost:8100"
    assert settings.historian_url == "http://historian-svc:8084"


def test_backoff_grows_and_caps():
    backoff = ExponentialBackoff(initial_s=1.0, maximum_s=4.0, jitter_ratio=0.0)
    assert [backoff.next_delay() for _ in range(4)] == [1.0, 2.0, 4.0, 4.0]
    backoff.reset()
    assert backoff.next_delay() == 1.0


def test_kafka_absent_is_tolerated():
    async def scenario():
        producer = KafkaJsonProducer("127.0.0.1:1", backoff=ExponentialBackoff(initial_s=0.05, maximum_s=0.1))
        await producer.start()
        delivered = await producer.send_json("asset.anomaly", "P-101", {"a": 1})
        stop = asyncio.Event()
        consumer = KafkaConsumerLoop("127.0.0.1:1", ("plant.tag.raw",), "test", lambda key, value: None, backoff=ExponentialBackoff(initial_s=0.05, maximum_s=0.1))
        task = asyncio.create_task(consumer.run(stop))
        await asyncio.sleep(1.5)
        stop.set()
        await asyncio.wait_for(task, timeout=15)
        await producer.stop()
        return delivered, producer.status(), consumer

    delivered, status, consumer = asyncio.run(scenario())
    assert delivered is False
    assert status["dropped"] == 1
    assert consumer.connected is False
    assert consumer.last_error is not None


def test_service_app_health_metrics_and_errors():
    app = create_service_app("t", "1")

    @app.get("/boom")
    def boom():
        raise ApiError(409, "CONFLICT_X", "conflict", {"a": 1})

    client = TestClient(app)
    assert client.get("/health").json() == {"status": "UP"}
    assert "python_info" in client.get("/metrics").text
    assert client.get("/boom").json() == {"code": "CONFLICT_X", "message": "conflict", "details": {"a": 1}}
    assert client.get("/missing").json()["code"] == "NOT_FOUND"


def test_mlflow_local_fallback_registers_versions_and_aliases(tmp_path):
    artifact_dir = tmp_path / "artifact"
    artifact_dir.mkdir()
    (artifact_dir / "weights.bin").write_bytes(b"x")
    registry = ModelRegistry("http://127.0.0.1:1", tmp_path / "mlruns", probe_timeout_s=0.5)
    first = registry.log_training("exp", "unit-model", {"p": 1}, {"mape": 2.0}, artifact_dir, "production", extra_json_artifacts={"profile.json": {"a": 1}})
    second = registry.log_training("exp", "unit-model", {"p": 2}, {"mape": 1.5}, artifact_dir, "challenger")
    assert first.tracking_uri.startswith("sqlite:///")
    assert (first.version, second.version) == (1, 2)
    production = registry.alias_metrics("unit-model", "production")
    assert production == (1, {"mape": 2.0})
    assert registry.set_alias("unit-model", "production", 2)
    assert registry.alias_metrics("unit-model", "production")[0] == 2
    assert model_version_label("unit-model", 2) == "unit-model@2"
    assert parse_model_version_label("unit-model@2") == 2
    assert parse_model_version_label(None) is None


def test_reference_profile_and_psi():
    import numpy as np

    from plantax_ai_common.drift import population_stability_index, reference_profile
    from plantax_ai_common.synthetic import nominal_operation

    tags = ("P-101.VIB", "P-101.FLOW")
    profile = reference_profile(nominal_operation(tags, seed=1), tags)
    vib = profile["features"]["P-101.VIB"]
    assert len(vib["edges"]) == 9 and abs(sum(vib["proportions"]) - 1.0) < 1e-6
    stable = nominal_operation(tags, samples=2000, seed=2)["P-101.VIB"]
    assert population_stability_index(vib["proportions"], stable, vib["edges"]) < 0.05
    assert population_stability_index(vib["proportions"], stable + 0.2, vib["edges"]) > 0.25
    assert np.isnan(population_stability_index(vib["proportions"], np.array([]), vib["edges"]))


def test_model_store_slots_and_local_versions(tmp_path):
    from plantax_ai_common.model_store import ACTIVE, CANDIDATE, ModelStore

    store = ModelStore(tmp_path / "svc")
    staging = store.staging_dir()
    (staging / "model.json").write_text("{}")
    store.commit(staging, CANDIDATE)
    assert (store.path(CANDIDATE) / "model.json").exists()
    store.promote_candidate()
    assert (store.path(ACTIVE) / "model.json").exists() and not store.path(CANDIDATE).exists()
    assert store.next_local_version(None) == 1
    assert store.next_local_version(5) == 5
    assert store.next_local_version(None) == 6
