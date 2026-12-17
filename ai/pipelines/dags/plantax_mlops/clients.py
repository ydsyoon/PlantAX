import time
from typing import Any

import httpx

from plantax_mlops.config import ModelSpec


class MlflowRestClient:
    def __init__(self, base_url: str, timeout_s: float = 10.0, transport: httpx.BaseTransport | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.client = httpx.Client(base_url=self.base_url, timeout=timeout_s, transport=transport)

    def reachable(self) -> bool:
        try:
            return self.client.get("/health").status_code == 200
        except httpx.HTTPError:
            return False

    def alias_version(self, name: str, alias: str) -> dict[str, Any] | None:
        response = self.client.get("/api/2.0/mlflow/registered-models/alias", params={"name": name, "alias": alias})
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json().get("model_version")

    def run_metrics(self, run_id: str) -> dict[str, float]:
        response = self.client.get("/api/2.0/mlflow/runs/get", params={"run_id": run_id})
        response.raise_for_status()
        return {item["key"]: float(item["value"]) for item in response.json()["run"]["data"].get("metrics", [])}

    def alias_metrics(self, name: str, alias: str) -> tuple[int, dict[str, float]] | None:
        version = self.alias_version(name, alias)
        if not version or not version.get("run_id"):
            return None
        return int(version["version"]), self.run_metrics(version["run_id"])

    def set_alias(self, name: str, alias: str, version: int) -> None:
        response = self.client.post("/api/2.0/mlflow/registered-models/alias", json={"name": name, "alias": alias, "version": str(version)})
        response.raise_for_status()

    def experiment_id(self, name: str) -> str:
        response = self.client.get("/api/2.0/mlflow/experiments/get-by-name", params={"experiment_name": name})
        if response.status_code == 200:
            return response.json()["experiment"]["experiment_id"]
        created = self.client.post("/api/2.0/mlflow/experiments/create", json={"name": name})
        created.raise_for_status()
        return created.json()["experiment_id"]

    def log_run(self, experiment: str, run_name: str, metrics: dict[str, float], params: dict[str, Any], tags: dict[str, str] | None = None) -> str:
        now_ms = int(time.time() * 1000)
        created = self.client.post(
            "/api/2.0/mlflow/runs/create",
            json={
                "experiment_id": self.experiment_id(experiment),
                "run_name": run_name,
                "start_time": now_ms,
                "tags": [{"key": key, "value": value} for key, value in (tags or {}).items()],
            },
        )
        created.raise_for_status()
        run_id = created.json()["run"]["info"]["run_id"]
        batch = self.client.post(
            "/api/2.0/mlflow/runs/log-batch",
            json={
                "run_id": run_id,
                "metrics": [{"key": key, "value": float(value), "timestamp": now_ms, "step": 0} for key, value in metrics.items()],
                "params": [{"key": key, "value": str(value)[:500]} for key, value in params.items()],
            },
        )
        batch.raise_for_status()
        finished = self.client.post("/api/2.0/mlflow/runs/update", json={"run_id": run_id, "status": "FINISHED", "end_time": int(time.time() * 1000)})
        finished.raise_for_status()
        return run_id


class ServiceClient:
    def __init__(self, spec: ModelSpec, timeout_s: float = 900.0, transport: httpx.BaseTransport | None = None) -> None:
        self.spec = spec
        self.client = httpx.Client(base_url=spec.api_base, timeout=timeout_s, transport=transport)

    def train_candidate(self, seed: int | None = None) -> dict[str, Any]:
        response = self.client.post("/train", json={"promote": False, "seed": seed})
        response.raise_for_status()
        return response.json()

    def promote(self, registered_version: int | None) -> dict[str, Any]:
        response = self.client.post("/promote", json={"version": registered_version})
        response.raise_for_status()
        return response.json()

    def status(self) -> dict[str, Any]:
        response = self.client.get("/status")
        response.raise_for_status()
        return response.json()

    def reference_profile(self) -> dict[str, Any]:
        response = self.client.get("/reference-profile")
        response.raise_for_status()
        return response.json()


def historian_series(historian_url: str, tags: list[str], hours: float, bucket: str = "1m", transport: httpx.BaseTransport | None = None) -> dict[str, list]:
    now_ms = int(time.time() * 1000)
    with httpx.Client(timeout=60.0, transport=transport) as client:
        response = client.get(
            f"{historian_url}/api/historian/series",
            params={"tags": ",".join(tags), "from": now_ms - int(hours * 3_600_000), "to": now_ms, "bucket": bucket},
        )
        response.raise_for_status()
        document = response.json()
    return document if isinstance(document, dict) else {}
