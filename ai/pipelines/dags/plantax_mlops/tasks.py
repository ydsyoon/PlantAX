import logging
import re
from typing import Any

import httpx

from plantax_mlops.clients import MlflowRestClient, ServiceClient, historian_series
from plantax_mlops.config import DRIFT_EXPERIMENT, PRODUCTION_ALIAS, STAGING_ALIAS, historian_url, mlflow_tracking_uri, spec_by_key
from plantax_mlops.gate import evaluate_gate
from plantax_mlops.psi import drift_report

logger = logging.getLogger(__name__)


def _mlflow() -> MlflowRestClient | None:
    client = MlflowRestClient(mlflow_tracking_uri())
    return client if client.reachable() else None


def _version_number(label: str | None) -> int | None:
    if not label or "@" not in label:
        return None
    try:
        return int(label.rsplit("@", 1)[1])
    except ValueError:
        return None


def train_candidate(spec_key: str, seed: int | None) -> dict[str, Any]:
    spec = spec_by_key(spec_key)
    response = ServiceClient(spec).train_candidate(seed)
    logger.info("%s candidate %s metrics=%s", spec.registered_model, response.get("version"), response.get("metrics"))
    return {
        "model": spec.registered_model,
        "version": response.get("version"),
        "registeredVersion": response.get("registeredVersion"),
        "runId": response.get("runId"),
        "metrics": response.get("metrics", {}),
        "seed": seed,
    }


def production_reference(spec_key: str) -> dict[str, Any]:
    spec = spec_by_key(spec_key)
    mlflow = _mlflow()
    if mlflow is not None:
        try:
            found = mlflow.alias_metrics(spec.registered_model, PRODUCTION_ALIAS)
        except httpx.HTTPError as error:
            logger.warning("mlflow alias lookup failed: %s", error)
            found = None
        if found is not None:
            return {"source": "mlflow", "version": found[0], "metrics": found[1]}
    status = ServiceClient(spec).status()
    return {"source": "service-status", "version": _version_number(status.get("version")), "metrics": status.get("metrics") or {}}


def gate(spec_key: str, candidate: dict[str, Any]) -> dict[str, Any]:
    spec = spec_by_key(spec_key)
    production = production_reference(spec_key)
    decision = evaluate_gate(spec, candidate.get("metrics") or {}, production.get("metrics"))
    logger.info("%s gate: %s", spec.registered_model, decision.reason)
    return {**decision.as_dict(), "metric": spec.gate_metric, "productionSource": production["source"], "productionVersion": production["version"]}


def promote(spec_key: str, candidate: dict[str, Any], decision: dict[str, Any], auto_promote: bool) -> dict[str, Any]:
    spec = spec_by_key(spec_key)
    registered_version = candidate.get("registeredVersion")
    mlflow = _mlflow()
    if not auto_promote:
        if mlflow is not None and registered_version is not None:
            mlflow.set_alias(spec.registered_model, STAGING_ALIAS, int(registered_version))
        return {"promoted": False, "awaitingApproval": True, "version": candidate.get("version"), "alias": STAGING_ALIAS}
    if mlflow is not None and registered_version is not None:
        mlflow.set_alias(spec.registered_model, PRODUCTION_ALIAS, int(registered_version))
    response = ServiceClient(spec).promote(registered_version)
    return {"promoted": True, "version": response.get("version"), "alias": PRODUCTION_ALIAS, "reason": decision.get("reason")}


def _metric_key(tag: str) -> str:
    return "psi." + re.sub(r"[^A-Za-z0-9_\-./ ]", "_", tag)


def drift_check(spec_key: str, window_hours: float, run_name: str) -> dict[str, Any]:
    spec = spec_by_key(spec_key)
    try:
        reference = ServiceClient(spec, timeout_s=30.0).reference_profile()
    except httpx.HTTPError as error:
        return {"model": spec.registered_model, "status": "NO_DATA", "reason": f"reference profile unavailable: {error}"}
    tags = list(reference.get("features", {}))
    try:
        series = historian_series(historian_url(), tags, window_hours)
    except httpx.HTTPError as error:
        return {"model": spec.registered_model, "status": "NO_DATA", "reason": f"historian unavailable: {error}"}
    report = drift_report(reference, series)
    report["model"] = spec.registered_model
    report["modelVersion"] = reference.get("modelVersion")
    metrics = {_metric_key(tag): item["psi"] for tag, item in report["features"].items() if item["psi"] is not None}
    if report["maxPsi"] is not None:
        metrics["psi.max"] = report["maxPsi"]
    mlflow = _mlflow()
    if mlflow is not None and metrics:
        report["mlflowRunId"] = mlflow.log_run(
            DRIFT_EXPERIMENT,
            run_name,
            metrics,
            {"model": spec.registered_model, "modelVersion": reference.get("modelVersion"), "windowHours": window_hours, "referenceSource": reference.get("source", "unknown")},
            {"plantax.drift.status": report["status"]},
        )
    logger.info("%s drift status=%s maxPsi=%s", spec.registered_model, report["status"], report["maxPsi"])
    return report
