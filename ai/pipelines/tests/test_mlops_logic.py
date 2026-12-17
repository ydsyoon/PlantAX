import json
import math
import random

import httpx
import pytest

from plantax_mlops import tasks
from plantax_mlops.clients import MlflowRestClient, ServiceClient, historian_series
from plantax_mlops.config import MODEL_SPECS, spec_by_key
from plantax_mlops.gate import evaluate_gate
from plantax_mlops.psi import bin_proportions, classify_psi, drift_report, population_stability_index


def reference_for(values, bins=10):
    ordered = sorted(values)
    edges = sorted({ordered[int(len(ordered) * index / bins)] for index in range(1, bins)})
    return {"edges": edges, "proportions": bin_proportions(values, edges)}


def test_psi_stable_vs_shifted():
    rng = random.Random(1)
    baseline = [rng.gauss(2.0, 0.05) for _ in range(5000)]
    profile = reference_for(baseline)
    same = [rng.gauss(2.0, 0.05) for _ in range(2000)]
    shifted = [rng.gauss(2.1, 0.05) for _ in range(2000)]
    assert population_stability_index(profile["proportions"], same, profile["edges"]) < 0.05
    assert population_stability_index(profile["proportions"], shifted, profile["edges"]) > 0.25
    assert population_stability_index(profile["proportions"], [], profile["edges"]) is None
    assert [classify_psi(value) for value in (None, 0.01, 0.15, 0.3)] == ["NO_DATA", "STABLE", "WARNING", "DRIFT"]


def test_psi_matches_numpy_reference_implementation():
    numpy = pytest.importorskip("numpy")
    rng = numpy.random.default_rng(3)
    expected_values = rng.normal(0, 1, 4000)
    actual_values = rng.normal(0.3, 1.2, 3000)
    edges = list(numpy.quantile(expected_values, numpy.linspace(0, 1, 11)[1:-1]))
    expected = numpy.histogram(expected_values, bins=[-math.inf, *edges, math.inf])[0] / len(expected_values)
    actual = numpy.histogram(actual_values, bins=[-math.inf, *edges, math.inf])[0] / len(actual_values)
    reference = float(numpy.sum((actual - expected) * numpy.log(actual / expected)))
    assert population_stability_index(list(expected), list(actual_values), edges) == pytest.approx(reference, rel=1e-6)


def test_drift_report_per_tag():
    rng = random.Random(2)
    reference = {"features": {"P-101.VIB": reference_for([rng.gauss(2.0, 0.05) for _ in range(3000)]), "P-101.FLOW": reference_for([rng.gauss(450, 0.4) for _ in range(3000)])}}
    series = {"P-101.VIB": [[index, rng.gauss(2.8, 0.05)] for index in range(600)], "P-101.FLOW": [[index, rng.gauss(450, 0.4)] for index in range(600)]}
    report = drift_report(reference, series)
    assert report["features"]["P-101.VIB"]["status"] == "DRIFT"
    assert report["features"]["P-101.FLOW"]["status"] == "STABLE"
    assert report["status"] == "DRIFT"
    assert drift_report(reference, {})["status"] == "NO_DATA"


def test_gate_rules():
    softsensor = spec_by_key("softsensor")
    assert evaluate_gate(softsensor, {"mape": 0.20, "ciCoverage": 0.9}, {"mape": 0.25}).promote
    assert not evaluate_gate(softsensor, {"mape": 0.249, "ciCoverage": 0.9}, {"mape": 0.25}).promote
    assert not evaluate_gate(softsensor, {"mape": 3.5, "ciCoverage": 0.9}, None).promote
    assert evaluate_gate(softsensor, {"mape": 1.0, "ciCoverage": 0.9}, None).promote
    anomaly = spec_by_key("anomaly")
    blocked = evaluate_gate(anomaly, {"rulMaeH": 0.1, "leadTimeH": 20.0, "falseAlarmRate": 0.0, "auc": 1.0}, {"rulMaeH": 0.5})
    assert not blocked.promote and "leadTimeH >= 24.0" in blocked.failed_constraints
    assert evaluate_gate(anomaly, {"rulMaeH": 0.3, "leadTimeH": 30.0, "falseAlarmRate": 0.0, "auc": 1.0}, {"rulMaeH": 0.5}).promote
    assert {spec.key for spec in MODEL_SPECS} == {"anomaly", "softsensor", "energy"}


def mlflow_transport(state):
    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/health":
            return httpx.Response(200, text="OK")
        if path == "/api/2.0/mlflow/registered-models/alias" and request.method == "GET":
            alias = state["aliases"].get((request.url.params["name"], request.url.params["alias"]))
            if alias is None:
                return httpx.Response(404, json={"error_code": "RESOURCE_DOES_NOT_EXIST"})
            return httpx.Response(200, json={"model_version": {"version": str(alias), "run_id": f"run-{alias}"}})
        if path == "/api/2.0/mlflow/registered-models/alias" and request.method == "POST":
            body = json.loads(request.content)
            state["aliases"][(body["name"], body["alias"])] = int(body["version"])
            return httpx.Response(200, json={})
        if path == "/api/2.0/mlflow/runs/get":
            run_id = request.url.params["run_id"]
            return httpx.Response(200, json={"run": {"data": {"metrics": [{"key": "mape", "value": state["metrics"][run_id]}]}}})
        if path == "/api/2.0/mlflow/experiments/get-by-name":
            return httpx.Response(404, json={"error_code": "RESOURCE_DOES_NOT_EXIST"})
        if path == "/api/2.0/mlflow/experiments/create":
            return httpx.Response(200, json={"experiment_id": "7"})
        if path == "/api/2.0/mlflow/runs/create":
            state["created"].append(json.loads(request.content))
            return httpx.Response(200, json={"run": {"info": {"run_id": "drift-1"}}})
        if path == "/api/2.0/mlflow/runs/log-batch":
            state["batches"].append(json.loads(request.content))
            return httpx.Response(200, json={})
        if path == "/api/2.0/mlflow/runs/update":
            return httpx.Response(200, json={})
        return httpx.Response(404)

    return httpx.MockTransport(handler)


def test_mlflow_rest_client_alias_and_logging():
    state = {"aliases": {("softsensor-t95", "production"): 3}, "metrics": {"run-3": 0.25}, "created": [], "batches": []}
    client = MlflowRestClient("http://mlflow:5000", transport=mlflow_transport(state))
    assert client.reachable()
    assert client.alias_metrics("softsensor-t95", "production") == (3, {"mape": 0.25})
    assert client.alias_metrics("softsensor-t95", "missing") is None
    client.set_alias("softsensor-t95", "production", 4)
    assert state["aliases"][("softsensor-t95", "production")] == 4
    assert client.log_run("plantax-drift", "r", {"psi.max": 0.3}, {"model": "x"}) == "drift-1"
    assert state["created"][0]["experiment_id"] == "7"
    assert state["batches"][0]["metrics"][0]["key"] == "psi.max"


def test_retrain_tasks_end_to_end_with_fake_services(monkeypatch):
    state = {"aliases": {("softsensor-t95", "production"): 3}, "metrics": {"run-3": 0.25}, "created": [], "batches": []}
    calls = []

    def service_handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.method, request.url.path, request.content and json.loads(request.content)))
        if request.url.path.endswith("/train"):
            return httpx.Response(200, json={"version": "softsensor-t95@4", "registeredVersion": 4, "runId": "run-4", "metrics": {"mape": 0.21, "ciCoverage": 0.9}})
        if request.url.path.endswith("/promote"):
            return httpx.Response(200, json={"version": "softsensor-t95@4", "promoted": True})
        return httpx.Response(404)

    monkeypatch.setattr(tasks, "MlflowRestClient", lambda base_url: MlflowRestClient(base_url, transport=mlflow_transport(state)))
    monkeypatch.setattr(tasks, "ServiceClient", lambda spec, timeout_s=900.0: ServiceClient(spec, transport=httpx.MockTransport(service_handler)))
    candidate = tasks.train_candidate("softsensor", 123)
    assert calls[0][2] == {"promote": False, "seed": 123}
    decision = tasks.gate("softsensor", candidate)
    assert decision["promote"] is True and decision["productionSource"] == "mlflow" and decision["productionVersion"] == 3
    held = tasks.promote("softsensor", candidate, decision, auto_promote=False)
    assert held["awaitingApproval"] and state["aliases"][("softsensor-t95", "staging")] == 4
    promoted = tasks.promote("softsensor", candidate, decision, auto_promote=True)
    assert promoted["promoted"] and state["aliases"][("softsensor-t95", "production")] == 4
    assert calls[-1][1] == "/api/ai/softsensor/promote" and calls[-1][2] == {"version": 4}


def test_drift_task_handles_missing_historian(monkeypatch):
    def service_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"modelVersion": "pump-anomaly@1", "features": {"P-101.VIB": {"edges": [1.9, 2.0, 2.1], "proportions": [0.25, 0.25, 0.25, 0.25]}}})

    def broken_series(*args, **kwargs):
        raise httpx.ConnectError("refused")

    monkeypatch.setattr(tasks, "ServiceClient", lambda spec, timeout_s=900.0: ServiceClient(spec, transport=httpx.MockTransport(service_handler)))
    monkeypatch.setattr(tasks, "historian_series", broken_series)
    assert tasks.drift_check("anomaly", 24, "run")["status"] == "NO_DATA"


def test_historian_series_request():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(dict(request.url.params))
        return httpx.Response(200, json={"P-101.VIB": [[1, 2.0]]})

    result = historian_series("http://historian:8084", ["P-101.VIB", "P-101.FLOW"], 24, transport=httpx.MockTransport(handler))
    assert result == {"P-101.VIB": [[1, 2.0]]}
    assert seen["tags"] == "P-101.VIB,P-101.FLOW" and seen["bucket"] == "1m"
    assert int(seen["to"]) - int(seen["from"]) == 24 * 3_600_000
