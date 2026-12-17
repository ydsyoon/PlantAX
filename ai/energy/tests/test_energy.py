import numpy as np
import pytest
from fastapi.testclient import TestClient

from plantax_ai_common import http_sources
from plantax_ai_common.mlflow_registry import ModelRegistry
from plantax_ai_common.settings import Settings
from plantax_ai_common.synthetic import heater_co, heater_efficiency
from plantax_energy import service as service_module
from plantax_energy import training as training_module
from plantax_energy.app import create_app
from plantax_energy.model import HeaterModel
from plantax_energy.optimizer import optimize_o2, solve_with_pyomo, solve_with_scipy
from plantax_energy.recommendation import HeaterState, build_recommendation
from plantax_energy.service import EnergyService
from plantax_energy.training import train_heater_model

RECOMMENDATION_KEYS = {"ts", "current", "recommended", "savings", "constraints", "modelVersion"}


@pytest.fixture(scope="module")
def trained():
    result = train_heater_model()
    result.model.version = "heater-eff@1"
    return result


@pytest.fixture
def settings(tmp_path):
    return Settings(
        kafka_enabled=False,
        sim_fallback_enabled=False,
        train_on_startup=False,
        model_dir=tmp_path / "models",
        historian_url="http://127.0.0.1:1",
        sim_url="http://127.0.0.1:1",
        mlflow_tracking_uri="sqlite:///" + (tmp_path / "mlflow.db").as_posix(),
        mlflow_local_dir=tmp_path / "mlruns",
        http_timeout_s=0.3,
    )


@pytest.fixture
def service(settings, trained):
    instance = EnergyService(settings, registry=ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir))
    instance.install_model(trained, 1)
    return instance


def test_regression_recovers_physics(trained):
    model = trained.model
    grid = np.linspace(1.5, 5.5, 41)
    assert np.max(np.abs(model.efficiency(grid) - heater_efficiency(grid))) < 0.3
    assert trained.metrics["rmse"] < 0.3
    assert model.knot == pytest.approx(2.0, abs=0.05)
    assert model.o2_floor_for_co(100.0) == pytest.approx(1.613, abs=0.05)
    assert model.co(4.0) == pytest.approx(heater_co(4.0), abs=5.0)


def test_pyomo_and_scipy_agree(trained):
    pyomo_result = solve_with_pyomo(trained.model, 100.0, 1.5, 6.0)
    scipy_result = solve_with_scipy(trained.model, 100.0, 1.5, 6.0)
    assert pyomo_result is not None and pyomo_result.solver == "pyomo-highs"
    assert pyomo_result.o2 == pytest.approx(2.0, abs=0.06)
    assert pyomo_result.o2 == pytest.approx(scipy_result.o2, abs=0.03)
    assert pyomo_result.co <= 100.0


def test_concurrent_pyomo_solves_do_not_deadlock(trained):
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: solve_with_pyomo(trained.model, 100.0, 1.5, 6.0), range(24), timeout=60))
    assert all(result is not None and result.solver == "pyomo-highs" for result in results)
    assert max(result.o2 for result in results) - min(result.o2 for result in results) < 1e-6


def test_constraints_bind_when_co_limit_is_tight(trained):
    result = optimize_o2(trained.model, co_max=40.0)
    assert result.co <= 40.5
    assert result.o2 >= result.o2_lower_bound - 1e-6
    floor_bound = optimize_o2(trained.model, o2_min=2.5)
    assert floor_bound.o2 == pytest.approx(2.5, abs=1e-3)


def test_non_concave_model_falls_back_to_scipy(trained):
    flipped = HeaterModel(**{**trained.model.__dict__, "lean_slope": 0.5})
    result = optimize_o2(flipped)
    assert result.solver == "scipy-bounded"


def test_recommendation_matches_spec_example(trained):
    optimum = optimize_o2(trained.model)
    document = build_recommendation(trained.model, HeaterState.defaults(), optimum, "default")
    assert RECOMMENDATION_KEYS <= set(document)
    assert set(document["current"]) == {"o2", "fuelTph", "efficiencyPct", "flueTemp", "coPpm"}
    assert set(document["recommended"]) == {"o2", "fuelTph", "efficiencyPct", "coPpm"}
    assert set(document["savings"]) == {"fuelPct", "fuelTpd", "krwPerDay", "co2Tpd"}
    assert document["current"] == {"o2": 4.0, "fuelTph": 9.65, "efficiencyPct": 88.6, "flueTemp": 187, "coPpm": 30}
    assert document["recommended"]["o2"] == 2.0
    assert document["recommended"]["fuelTph"] == pytest.approx(9.29, abs=0.03)
    assert document["recommended"]["efficiencyPct"] == pytest.approx(92.0, abs=0.2)
    assert document["recommended"]["coPpm"] <= 100
    assert document["savings"]["fuelPct"] == pytest.approx(3.7, abs=0.15)
    assert document["savings"]["fuelTpd"] == pytest.approx(8.6, abs=0.3)
    assert document["savings"]["krwPerDay"] == int(round(document["savings"]["fuelTpd"] * 650_000))
    assert document["savings"]["co2Tpd"] == pytest.approx(document["savings"]["fuelTpd"] * 3.15, abs=0.06)
    assert document["constraints"] == {"coMaxPpm": 100.0, "o2Min": 1.5}
    assert document["modelVersion"] == "heater-eff@1"


def test_recommendation_when_already_optimal_or_infeasible(trained):
    optimum = optimize_o2(trained.model)
    optimal = build_recommendation(trained.model, HeaterState(o2=2.0), optimum, "x")
    assert optimal["savings"]["fuelPct"] == pytest.approx(0.0, abs=0.1)
    unsafe = build_recommendation(trained.model, HeaterState(o2=1.3, co_ppm=210.0), optimum, "x")
    assert unsafe["recommended"]["o2"] >= 1.6
    assert unsafe["recommended"]["coPpm"] <= 100


def test_current_state_source_fallbacks(service, monkeypatch):
    assert service.current_state()[1] == "default"
    monkeypatch.setattr(service_module, "latest_plant_values", lambda *args: ({"H-101.O2": 3.0, "H-101.FUEL_FLOW": 9.5}, "sim", {}))
    state, source = service.current_state()
    assert source == "sim" and state.o2 == 3.0 and state.fuel_tph == 9.5


def test_latest_plant_values_prefers_historian(monkeypatch):
    responses = {
        "http://h/api/historian/tags/latest": None,
        "http://s/api/sim/snapshot": {"ts": 1, "values": {"H-101.O2": 3.5, "GD-101.H2S": 0.1}},
    }
    monkeypatch.setattr(http_sources, "fetch_json", lambda url, timeout_s=3.0, params=None: responses.get(url))
    values, source, _ = http_sources.latest_plant_values("http://h", "http://s")
    assert source == "sim" and values["H-101.O2"] == 3.5
    responses["http://h/api/historian/tags/latest"] = {"ts": 2, "values": {"H-101.O2": 2.5}}
    assert http_sources.latest_plant_values("http://h", "http://s")[1] == "historian"


def test_training_prefers_historian_series_when_rich_enough(monkeypatch):
    from plantax_ai_common.synthetic import simulate_heater

    frame = simulate_heater(48.0, seed=9)
    stamps = list(range(0, len(frame["H-101.O2"]) * 60000, 60000))
    series = {tag: [[ts, float(value)] for ts, value in zip(stamps, frame[tag])] for tag in training_module.FIT_TAGS}
    monkeypatch.setattr(training_module, "fetch_json", lambda url, timeout_s=5.0, params=None: series)
    result = train_heater_model(historian_url="http://historian")
    assert result.params["dataSource"] == "historian"
    assert result.model.knot == pytest.approx(2.0, abs=0.1)


def test_api(settings, service):
    with TestClient(create_app(settings, service)) as client:
        assert client.get("/health").json() == {"status": "UP"}
        recommendation = client.get("/api/ai/energy/recommendation").json()
        assert RECOMMENDATION_KEYS <= set(recommendation)
        assert recommendation["source"] == "default"
        what_if = client.post("/api/ai/energy/optimize", json={"o2": 3.0, "fuelTph": 9.5, "flueTemp": 181, "feedTph": 450}).json()
        assert what_if["current"]["o2"] == 3.0
        assert what_if["recommended"]["o2"] == 2.0
        assert what_if["savings"]["fuelPct"] > 1.0
        assert client.post("/api/ai/energy/optimize", json={"o2": 99}).json()["code"] == "VALIDATION_ERROR"
        status = client.get("/api/ai/energy/status").json()
        assert status["model"] == "heater-eff" and status["version"] == "heater-eff@1"
        assert status["solver"] == "pyomo-highs"
        trained = client.post("/api/ai/energy/train", json={"promote": False}).json()
        assert trained["promoted"] is False and "rmse" in trained["metrics"]
        assert client.post("/api/ai/energy/promote", json={}).json()["promoted"] is True
        assert client.get("/api/ai/energy/status").json()["version"] == trained["version"]
        assert set(client.get("/api/ai/energy/reference-profile").json()["features"]) == set(training_module.DRIFT_TAGS)
        assert "plantax_energy" in client.get("/metrics").text
