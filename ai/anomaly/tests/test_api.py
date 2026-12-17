from fastapi.testclient import TestClient

from plantax_ai_common.synthetic import frame_to_snapshots, simulate_pump
from plantax_ai_common.tags import PUMP_TAGS
from plantax_anomaly.app import create_app


def window_from(frame, count=40):
    snapshots = frame_to_snapshots(frame, PUMP_TAGS, 1_765_000_000_000)
    return [{"ts": item["ts"], "simClockH": item["simClockH"], "values": item["values"]} for item in snapshots[-count:]]


def test_health_metrics_status(settings, service):
    with TestClient(create_app(settings, service)) as client:
        assert client.get("/health").json() == {"status": "UP"}
        assert "plantax_anomaly" in client.get("/metrics").text
        status = client.get("/api/ai/anomaly/status").json()
        assert status["model"] == "pump-anomaly"
        assert status["version"] == "pump-anomaly@1"
        assert status["threshold"] == 0.6
        assert status["trainedAt"].endswith("Z")
        assert "leadTimeH" in status["metrics"]
        assert client.get("/api/ai/anomaly/scores/latest").json() == []


def test_score_endpoint(settings, service):
    with TestClient(create_app(settings, service)) as client:
        normal = client.post("/api/ai/anomaly/score", json={"equipmentId": "P-101", "window": window_from(simulate_pump(2.0, seed=31))})
        assert normal.status_code == 200
        body = normal.json()
        assert body["severity"] == "NORMAL"
        assert body["modelVersion"] == "pump-anomaly@1"
        assert {"equipmentId", "score", "severity", "rulHours", "contributions", "ts", "simClockH"} <= set(body)
        degraded_frame = simulate_pump(36.0, seed=32, degradation_start_h=0.0)
        degraded = client.post("/api/ai/anomaly/score", json={"equipmentId": "P-101", "window": window_from(degraded_frame, 2000)}).json()
        assert degraded["severity"] in {"WARNING", "CRITICAL"}
        assert degraded["rulHours"] is not None
        unknown = client.post("/api/ai/anomaly/score", json={"equipmentId": "P-999", "window": window_from(simulate_pump(1.0, seed=33))})
        assert unknown.status_code == 404
        assert unknown.json()["code"] == "EQUIPMENT_NOT_FOUND"
        missing = client.post("/api/ai/anomaly/score", json={"window": [{"ts": 1, "values": {"P-101.VIB": 2.0}}]})
        assert missing.status_code == 422
        assert missing.json()["code"] == "MISSING_TAGS"
        invalid = client.post("/api/ai/anomaly/score", json={"window": "x"})
        assert invalid.json()["code"] == "VALIDATION_ERROR"


def test_train_candidate_then_promote(settings, service):
    with TestClient(create_app(settings, service)) as client:
        trained = client.post("/api/ai/anomaly/train", json={"promote": False})
        assert trained.status_code == 200
        body = trained.json()
        assert body["promoted"] is False
        assert body["version"].startswith("pump-anomaly@")
        assert body["registeredVersion"] == 1
        assert "auc" in body["metrics"]
        assert client.get("/api/ai/anomaly/status").json()["candidateVersion"] == body["version"]
        mismatch = client.post("/api/ai/anomaly/promote", json={"version": 99})
        assert mismatch.status_code == 409
        promoted = client.post("/api/ai/anomaly/promote", json={"version": body["registeredVersion"]})
        assert promoted.status_code == 200
        assert client.get("/api/ai/anomaly/status").json()["version"] == body["version"]
        assert service.registry.alias_metrics("pump-anomaly", "production")[0] == 1
        again = client.post("/api/ai/anomaly/train").json()
        assert again["version"] == "pump-anomaly@2"
        assert again["promoted"] is True
        assert client.post("/api/ai/anomaly/promote").json()["code"] == "NO_CANDIDATE"
        profile = client.get("/api/ai/anomaly/reference-profile").json()
        assert set(profile["features"]) == set(PUMP_TAGS)
