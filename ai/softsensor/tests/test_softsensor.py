import asyncio
import json

import numpy as np
from fastapi.testclient import TestClient

from plantax_ai_common.synthetic import NOMINAL_VALUES, naphtha_t95, simulate_column, snapshot_to_sparkplug
from plantax_ai_common.tags import SOFTSENSOR_FEATURE_TAGS
from plantax_softsensor.app import create_app
from plantax_softsensor.model import SoftSensorModel

NOMINAL = {tag: NOMINAL_VALUES[tag] for tag in SOFTSENSOR_FEATURE_TAGS}
SOFTSENSOR_KEYS = {"ts", "simClockH", "unit", "target", "value", "ciLo", "ciHi", "modelVersion", "shap"}


def test_holdout_metrics_meet_target(trained):
    assert trained.metrics["mape"] <= 3.0
    assert trained.metrics["mape"] < 0.5
    assert trained.metrics["r2"] > 0.9
    assert 0.85 <= trained.metrics["ciCoverage"] <= 0.97
    assert trained.metrics["trainSeconds"] < 60.0


def test_independent_evaluation_and_bypass_shift(trained):
    frame = simulate_column(1500, seed=999, bypass_fraction=0.3)
    matrix = np.column_stack([frame[tag] for tag in SOFTSENSOR_FEATURE_TAGS])
    predicted, lower, upper = trained.model.predict_matrix(matrix)
    mape = np.mean(np.abs(predicted - frame["NAPHTHA_T95"]) / frame["NAPHTHA_T95"]) * 100
    assert mape < 1.0
    assert np.all(lower <= predicted) and np.all(predicted <= upper)
    bypass = dict(NOMINAL)
    bypass.update({"C-101.FEED_FLOW": 380.0, "C-101.TOP_TEMP": 124.0, "C-101.NAPHTHA_DRAW_TEMP": 154.0, "C-101.REFLUX_RATIO": 1.35})
    shift = trained.model.predict(bypass).value - trained.model.predict(NOMINAL).value
    expected = float(naphtha_t95(124.0, 154.0, 1.35, 380.0) - naphtha_t95(121.0, 150.0, 1.5, 450.0))
    assert abs(shift - expected) < 1.5


def test_shap_explains_physical_drivers(trained):
    shifted = dict(NOMINAL)
    shifted["C-101.TOP_TEMP"] = 124.0
    prediction = trained.model.predict(shifted)
    assert len(prediction.shap) == 5
    assert prediction.shap[0]["tag"] == "C-101.TOP_TEMP"
    assert prediction.shap[0]["value"] > 0


def test_model_roundtrip(trained, tmp_path):
    trained.model.save(tmp_path)
    loaded = SoftSensorModel.load(tmp_path)
    assert loaded.predict(NOMINAL) == trained.model.predict(NOMINAL)


def test_publication_payload_from_tag_cache(service):
    snapshot = {"ts": 1_765_000_000_000, "simClockH": 4.5, "values": NOMINAL}
    service.ingest_record("spBv1.0/ULSAN/DDATA/edge-01/CDU", json.dumps(snapshot_to_sparkplug(snapshot, 1)).encode())
    published = []

    class Recorder:
        async def send_json(self, topic, key, document):
            published.append((topic, key, document))
            return True

    service.producer = Recorder()
    document = asyncio.run(service.publish_once())
    assert set(document) == SOFTSENSOR_KEYS
    assert document["unit"] == "CDU-1"
    assert document["target"] == "NAPHTHA_T95"
    assert document["modelVersion"] == "softsensor-t95@2"
    assert document["simClockH"] == 4.5
    assert document["ciLo"] <= document["value"] <= document["ciHi"]
    assert 166.0 < document["value"] < 170.0
    assert published[0][0] == "prod.softsensor" and published[0][1] == "CDU-1"
    assert all(set(item) == {"tag", "value"} for item in document["shap"])


def test_no_publication_without_data(service):
    assert asyncio.run(service.publish_once()) is None


def test_api(settings, service):
    with TestClient(create_app(settings, service)) as client:
        assert client.get("/health").json() == {"status": "UP"}
        assert client.get("/api/ai/softsensor/latest").json()["code"] == "NO_DATA"
        prediction = client.post("/api/ai/softsensor/predict", json={"values": NOMINAL}).json()
        assert {"value", "ciLo", "ciHi", "shap"} <= set(prediction)
        assert prediction["imputedTags"] == []
        partial = client.post("/api/ai/softsensor/predict", json={"values": {"C-101.TOP_TEMP": 121.0}}).json()
        assert "C-101.FEED_FLOW" in partial["imputedTags"]
        assert client.post("/api/ai/softsensor/predict", json={"values": {}}).status_code == 422
        status = client.get("/api/ai/softsensor/status").json()
        assert status["version"] == "softsensor-t95@2"
        assert status["metrics"]["mape"] <= 3.0
        trained = client.post("/api/ai/softsensor/train", json={"promote": False}).json()
        assert trained["promoted"] is False and trained["registeredVersion"] == 1
        assert client.post("/api/ai/softsensor/promote", json={"version": 1}).json()["promoted"] is True
        assert client.get("/api/ai/softsensor/status").json()["version"] == "softsensor-t95@1"
        profile = client.get("/api/ai/softsensor/reference-profile").json()
        assert set(profile["features"]) == set(SOFTSENSOR_FEATURE_TAGS)
        assert "plantax_softsensor" in client.get("/metrics").text
