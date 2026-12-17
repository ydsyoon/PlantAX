import pytest
from fastapi.testclient import TestClient

from process_sim.engine import SimulationEngine
from process_sim.metrics import SimulationMetrics
from process_sim.rest_api import create_app
from process_sim.runtime import SimulationRuntime


@pytest.fixture
def runtime(clock) -> SimulationRuntime:
    return SimulationRuntime(SimulationEngine(seed=42, time_scale=60.0, wall_clock_ms=clock))


@pytest.fixture
def client(runtime: SimulationRuntime) -> TestClient:
    metrics = SimulationMetrics(runtime.engine)
    runtime.add_listener(metrics.observe)
    return TestClient(create_app(runtime, metrics))


def assert_error_body(response, status: int, code: str) -> None:
    assert response.status_code == status
    body = response.json()
    assert body["code"] == code
    assert isinstance(body["message"], str)
    assert isinstance(body["details"], dict)


def test_health_and_metrics(client: TestClient, runtime: SimulationRuntime):
    assert client.get("/health").json() == {"status": "UP"}
    runtime.publish_tick()
    response = client.get("/metrics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")
    text = response.text
    assert 'plantax_sim_tag_value{tag="P-101.VIB"}' in text
    assert "plantax_sim_snapshots_total 2.0" in text
    assert "plantax_sim_time_scale 60.0" in text


def test_tags_endpoint_lists_metadata(client: TestClient):
    tags = client.get("/api/sim/tags").json()
    assert len(tags) == 31
    vib = next(tag for tag in tags if tag["name"] == "P-101.VIB")
    assert vib == {
        "name": "P-101.VIB",
        "unit": "mm/s",
        "equipment": "P-101",
        "description": "베어링 진동 RMS",
        "lo": 1.8,
        "hi": 2.3,
    }
    assert {tag["name"] for tag in tags} >= {"GD-101.H2S", "GD-102.O2", "H-101.O2"}


def test_snapshot_includes_gas_tags(client: TestClient, runtime: SimulationRuntime):
    runtime.publish_tick()
    body = client.get("/api/sim/snapshot").json()
    assert set(body) == {"ts", "simTimeMs", "simClockH", "values"}
    assert body["simTimeMs"] == 60_000
    assert body["simClockH"] == pytest.approx(60_000 / 3_600_000)
    assert len(body["values"]) == 31
    assert "GD-101.H2S" in body["values"]
    assert body["values"]["C-101.FEED_FLOW"] == pytest.approx(450.0, abs=2.0)


def test_state_shape(client: TestClient):
    state = client.get("/api/sim/state").json()
    assert state["timeScale"] == 60.0
    assert set(state["scenarios"]) == {"pumpDegradation", "bypass", "gasLeaks", "meterFault"}
    assert set(state["scenarios"]["pumpDegradation"]) >= {"active", "progress", "durationSimHours"}
    assert state["setpoints"] == {"H-101.O2_SP": 4.0, "C-101.FEED_SP": 450.0}


def test_time_scale_endpoint(client: TestClient):
    assert client.post("/api/sim/time-scale", json={"scale": 600}).json()["timeScale"] == 600.0
    assert_error_body(client.post("/api/sim/time-scale", json={"scale": 0}), 422, "INVALID_TIME_SCALE")
    assert_error_body(client.post("/api/sim/time-scale", json={"scale": 5000}), 422, "INVALID_TIME_SCALE")
    assert_error_body(client.post("/api/sim/time-scale", json={}), 422, "VALIDATION_ERROR")


def test_setpoints_endpoint(client: TestClient):
    state = client.post("/api/sim/setpoints", json={"H-101.O2_SP": 2.0}).json()
    assert state["setpoints"]["H-101.O2_SP"] == 2.0
    state = client.post("/api/sim/setpoints", json={"C-101.FEED_SP": 430}).json()
    assert state["setpoints"]["C-101.FEED_SP"] == 430.0
    assert_error_body(client.post("/api/sim/setpoints", json={"X.Y": 1.0}), 422, "UNKNOWN_SETPOINT")
    assert_error_body(client.post("/api/sim/setpoints", json={"H-101.O2_SP": 99}), 422, "SETPOINT_OUT_OF_RANGE")


def test_pump_scenarios(client: TestClient, runtime: SimulationRuntime):
    state = client.post("/api/sim/scenarios/pump-degradation", json={"durationSimHours": 24}).json()
    assert state["scenarios"]["pumpDegradation"]["active"] is True
    assert state["scenarios"]["pumpDegradation"]["durationSimHours"] == 24.0
    runtime.engine.advance_sim_hours(6.0)
    progress = client.get("/api/sim/state").json()["scenarios"]["pumpDegradation"]["progress"]
    assert progress == pytest.approx(0.25)
    repaired = client.post("/api/sim/scenarios/pump-repair").json()
    assert repaired["scenarios"]["pumpDegradation"]["progress"] == 0.0
    assert repaired["scenarios"]["pumpDegradation"]["active"] is False
    default_duration = client.post("/api/sim/scenarios/pump-degradation").json()
    assert default_duration["scenarios"]["pumpDegradation"]["durationSimHours"] == 48.0


def test_bypass_meter_fault_and_reset(client: TestClient):
    assert client.post("/api/sim/scenarios/bypass", json={"active": True}).json()["scenarios"]["bypass"]["active"]
    assert client.post("/api/sim/scenarios/meter-fault", json={"active": True}).json()["scenarios"]["meterFault"][
        "active"
    ]
    client.post("/api/sim/setpoints", json={"H-101.O2_SP": 2.5})
    state = client.post("/api/sim/reset").json()
    assert state["scenarios"]["bypass"]["active"] is False
    assert state["scenarios"]["meterFault"]["active"] is False
    assert state["setpoints"]["H-101.O2_SP"] == 4.0


def test_gas_leak_endpoint(client: TestClient, runtime: SimulationRuntime):
    state = client.post(
        "/api/sim/scenarios/gas-leak",
        json={"detectorId": "GD-101", "gas": "H2S", "peak": 25, "durationSimMin": 60},
    ).json()
    leak = state["scenarios"]["gasLeaks"][0]
    assert leak["detectorId"] == "GD-101"
    assert leak["gas"] == "H2S"
    assert leak["peak"] == 25.0
    assert leak["durationSimMin"] == 60.0
    for _ in range(10):
        runtime.publish_tick()
    assert client.get("/api/sim/snapshot").json()["values"]["GD-101.H2S"] == pytest.approx(25.0, abs=0.2)
    assert_error_body(
        client.post("/api/sim/scenarios/gas-leak", json={"detectorId": "GD-109", "gas": "H2S", "peak": 5}),
        422,
        "UNKNOWN_DETECTOR",
    )
    assert_error_body(client.post("/api/sim/scenarios/gas-leak", json={"gas": "H2S"}), 422, "VALIDATION_ERROR")


def test_lab_endpoints(client: TestClient, runtime: SimulationRuntime):
    latest = client.get("/api/sim/lab/latest").json()
    assert set(latest) == {"sampleId", "sampleTs", "simClockH", "t95"}
    assert latest["sampleId"] == "LAB-000001"
    runtime.engine.advance_sim_hours(8.0)
    samples = client.get("/api/sim/lab", params={"limit": 20}).json()
    assert [sample["sampleId"] for sample in samples] == ["LAB-000003", "LAB-000002", "LAB-000001"]
    assert client.get("/api/sim/lab/latest").json()["sampleId"] == "LAB-000003"
    assert len(client.get("/api/sim/lab", params={"limit": 1}).json()) == 1
    assert_error_body(client.get("/api/sim/lab", params={"limit": 0}), 422, "VALIDATION_ERROR")


def test_unknown_route_uses_error_format(client: TestClient):
    assert_error_body(client.get("/api/sim/unknown"), 404, "NOT_FOUND")
