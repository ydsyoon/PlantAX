import json
import logging
import os
import tempfile
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

logger = logging.getLogger(__name__)

os.environ.setdefault("MLFLOW_SUPPRESS_PRINTING_URL_TO_STDOUT", "true")
os.environ.setdefault("MLFLOW_DISABLE_AGENT_HINT", "1")

PRODUCTION_ALIAS = "production"
CHALLENGER_ALIAS = "challenger"


@dataclass(frozen=True)
class RegisteredRun:
    run_id: str | None
    version: int | None
    tracking_uri: str
    experiment: str


def local_tracking_uri(local_dir: Path) -> str:
    resolved = local_dir.resolve()
    resolved.mkdir(parents=True, exist_ok=True)
    return "sqlite:///" + resolved.joinpath("mlflow.db").as_posix()


def _is_remote(uri: str) -> bool:
    return uri.startswith("http://") or uri.startswith("https://")


class ModelRegistry:
    def __init__(self, tracking_uri: str, local_dir: Path, probe_timeout_s: float = 2.0) -> None:
        self.configured_uri = tracking_uri
        self.local_dir = local_dir
        self.probe_timeout_s = probe_timeout_s
        self._resolved_uri: str | None = None
        self._resolved_at = 0.0
        self._lock = threading.Lock()

    def resolve_tracking_uri(self) -> str:
        with self._lock:
            if self._resolved_uri is not None and time.monotonic() - self._resolved_at < 60.0:
                return self._resolved_uri
            uri = self.configured_uri
            if _is_remote(uri):
                try:
                    response = httpx.get(f"{uri}/health", timeout=self.probe_timeout_s)
                    reachable = response.status_code == 200
                except httpx.HTTPError:
                    reachable = False
                if not reachable:
                    logger.warning("mlflow %s unreachable, falling back to local store", uri)
                    uri = local_tracking_uri(self.local_dir)
            elif uri.startswith("file:"):
                os.environ.setdefault("MLFLOW_ALLOW_FILE_STORE", "true")
            elif not uri.startswith("sqlite:"):
                uri = local_tracking_uri(self.local_dir)
            self._resolved_uri = uri
            self._resolved_at = time.monotonic()
            return uri

    def _client(self):
        from mlflow import MlflowClient

        uri = self.resolve_tracking_uri()
        return MlflowClient(tracking_uri=uri, registry_uri=uri), uri

    def _experiment_id(self, client, experiment: str, uri: str) -> str:
        existing = client.get_experiment_by_name(experiment)
        if existing is not None:
            return existing.experiment_id
        if _is_remote(uri):
            return client.create_experiment(experiment)
        artifact_root = self.local_dir.resolve().joinpath("artifacts", experiment)
        artifact_root.mkdir(parents=True, exist_ok=True)
        return client.create_experiment(experiment, artifact_location=artifact_root.as_uri())

    def log_training(
        self,
        experiment: str,
        registered_model: str,
        params: dict[str, Any],
        metrics: dict[str, float],
        artifact_dir: Path | None,
        alias: str | None,
        tags: dict[str, str] | None = None,
        extra_json_artifacts: dict[str, Any] | None = None,
    ) -> RegisteredRun:
        from mlflow.entities import Metric, Param, RunTag
        from mlflow.exceptions import MlflowException

        try:
            client, uri = self._client()
            experiment_id = self._experiment_id(client, experiment, uri)
            run = client.create_run(experiment_id, tags={"plantax.model": registered_model, **(tags or {})})
            run_id = run.info.run_id
            now_ms = int(time.time() * 1000)
            client.log_batch(
                run_id,
                metrics=[Metric(key, float(value), now_ms, 0) for key, value in metrics.items() if value is not None],
                params=[Param(key, str(value)[:500]) for key, value in params.items()],
                tags=[RunTag(key, value) for key, value in (tags or {}).items()],
            )
            if artifact_dir is not None and artifact_dir.exists():
                client.log_artifacts(run_id, str(artifact_dir), artifact_path="model")
            if extra_json_artifacts:
                with tempfile.TemporaryDirectory() as staging:
                    for name, document in extra_json_artifacts.items():
                        Path(staging, name).write_text(json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8")
                    client.log_artifacts(run_id, staging, artifact_path="reports")
            client.set_terminated(run_id)
            try:
                client.create_registered_model(registered_model, description=f"PlantAX {registered_model}")
            except MlflowException as error:
                if "RESOURCE_ALREADY_EXISTS" not in str(error.error_code) and "already exists" not in str(error):
                    raise
            source = f"{client.get_run(run_id).info.artifact_uri}/model"
            model_version = client.create_model_version(registered_model, source=source, run_id=run_id)
            version = int(model_version.version)
            if alias:
                client.set_registered_model_alias(registered_model, alias, str(version))
            return RegisteredRun(run_id, version, uri, experiment)
        except Exception as error:
            logger.warning("mlflow logging failed: %s: %s", type(error).__name__, error)
            return RegisteredRun(None, None, self.configured_uri, experiment)

    def set_alias(self, registered_model: str, alias: str, version: int) -> bool:
        try:
            client, _ = self._client()
            client.set_registered_model_alias(registered_model, alias, str(version))
            return True
        except Exception as error:
            logger.warning("mlflow alias update failed: %s", error)
            return False

    def alias_metrics(self, registered_model: str, alias: str) -> tuple[int, dict[str, float]] | None:
        try:
            client, _ = self._client()
            model_version = client.get_model_version_by_alias(registered_model, alias)
            run = client.get_run(model_version.run_id)
            return int(model_version.version), dict(run.data.metrics)
        except Exception:
            return None

    def log_metrics_run(self, experiment: str, run_name: str, metrics: dict[str, float], params: dict[str, Any] | None = None) -> str | None:
        from mlflow.entities import Metric, Param

        try:
            client, uri = self._client()
            experiment_id = self._experiment_id(client, experiment, uri)
            run = client.create_run(experiment_id, run_name=run_name)
            now_ms = int(time.time() * 1000)
            client.log_batch(
                run.info.run_id,
                metrics=[Metric(key, float(value), now_ms, 0) for key, value in metrics.items()],
                params=[Param(key, str(value)[:500]) for key, value in (params or {}).items()],
            )
            client.set_terminated(run.info.run_id)
            return run.info.run_id
        except Exception as error:
            logger.warning("mlflow metrics logging failed: %s", error)
            return None


def model_version_label(registered_model: str, version: int) -> str:
    return f"{registered_model}@{version}"


def parse_model_version_label(label: str | None) -> int | None:
    if not label or "@" not in label:
        return None
    try:
        return int(label.rsplit("@", 1)[1])
    except ValueError:
        return None
