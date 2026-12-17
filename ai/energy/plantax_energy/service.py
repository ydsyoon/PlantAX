import json
import logging
import threading
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from prometheus_client import Counter, Gauge

from plantax_ai_common.http_sources import latest_plant_values
from plantax_ai_common.mlflow_registry import CHALLENGER_ALIAS, PRODUCTION_ALIAS, ModelRegistry, model_version_label
from plantax_ai_common.model_store import ACTIVE, CANDIDATE, ModelStore
from plantax_ai_common.settings import Settings
from plantax_ai_common.web import ApiError
from plantax_energy.model import CO_MAX_PPM, MODEL_NAME, O2_MIN, HeaterModel
from plantax_energy.optimizer import optimize_o2
from plantax_energy.recommendation import HeaterState, build_recommendation
from plantax_energy.training import TrainingConfig, TrainingResult, train_heater_model

logger = logging.getLogger(__name__)

EXPERIMENT = "plantax-energy"

RECOMMENDATIONS = Counter("plantax_energy_recommendations_total", "Energy recommendations computed", ["source"])
SAVING_GAUGE = Gauge("plantax_energy_fuel_saving_pct", "Latest recommended fuel saving percent")


@dataclass
class Candidate:
    model: HeaterModel
    version: int
    reference: dict


class EnergyService:
    def __init__(self, settings: Settings, registry: ModelRegistry | None = None, training_config: TrainingConfig | None = None) -> None:
        self.settings = settings
        self.registry = registry or ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir)
        self.training_config = training_config or TrainingConfig()
        self.store = ModelStore(Path(settings.model_dir) / "energy")
        self.model: HeaterModel | None = None
        self.reference: dict | None = None
        self.candidate: Candidate | None = None
        self.training_lock = threading.Lock()
        self.bootstrap_error: str | None = None
        self.last_solver: str | None = None

    def ensure_model(self) -> None:
        active = self.store.path(ACTIVE)
        try:
            if HeaterModel.exists(active):
                self.model = HeaterModel.load(active)
                reference_path = active / "reference_profile.json"
                if reference_path.exists():
                    self.reference = json.loads(reference_path.read_text(encoding="utf-8"))
                return
            if self.settings.train_on_startup:
                self.train(promote=True)
        except Exception as error:
            self.bootstrap_error = f"{type(error).__name__}: {error}"
            logger.exception("energy bootstrap failed")

    def install_model(self, result: TrainingResult, version: int) -> None:
        result.model.version = model_version_label(MODEL_NAME, version)
        self.model = result.model
        self.reference = result.reference

    def train(self, promote: bool = True, seed: int | None = None) -> dict[str, Any]:
        if not self.training_lock.acquire(blocking=False):
            raise ApiError(409, "TRAINING_IN_PROGRESS", "재학습이 이미 진행 중입니다.")
        try:
            config = replace(self.training_config, seed=seed) if seed is not None else self.training_config
            result = train_heater_model(config, self.settings.historian_url)
            staging = self.store.staging_dir()
            result.model.save(staging)
            (staging / "reference_profile.json").write_text(json.dumps(result.reference), encoding="utf-8")
            registered = self.registry.log_training(
                EXPERIMENT,
                MODEL_NAME,
                result.params,
                result.metrics,
                staging,
                PRODUCTION_ALIAS if promote else CHALLENGER_ALIAS,
                tags={"plantax.service": "ai-energy", "plantax.equipment": "H-101"},
                extra_json_artifacts={"reference_profile.json": result.reference},
            )
            version = self.store.next_local_version(registered.version)
            result.model.version = model_version_label(MODEL_NAME, version)
            result.model.run_id = registered.run_id
            result.model.save(staging)
            if promote:
                self.store.commit(staging, ACTIVE)
                self.install_model(result, version)
                self.candidate = None
            else:
                self.store.commit(staging, CANDIDATE)
                self.candidate = Candidate(result.model, version, result.reference)
            return {
                "model": MODEL_NAME,
                "version": model_version_label(MODEL_NAME, version),
                "registeredVersion": registered.version,
                "runId": registered.run_id,
                "trackingUri": registered.tracking_uri,
                "promoted": promote,
                "metrics": {key: round(float(value), 4) for key, value in result.metrics.items()},
                "trainedAt": result.model.trained_at,
            }
        finally:
            self.training_lock.release()

    def promote(self, version: int | None) -> dict[str, Any]:
        candidate = self.candidate
        if candidate is None:
            raise ApiError(409, "NO_CANDIDATE", "승격할 후보 모델이 없습니다.")
        if version is not None and version != candidate.version:
            raise ApiError(409, "VERSION_MISMATCH", "후보 모델 버전이 일치하지 않습니다.", {"candidate": candidate.version, "requested": version})
        self.store.promote_candidate()
        self.model = candidate.model
        self.reference = candidate.reference
        self.candidate = None
        self.registry.set_alias(MODEL_NAME, PRODUCTION_ALIAS, candidate.version)
        return {"model": MODEL_NAME, "version": model_version_label(MODEL_NAME, candidate.version), "promoted": True}

    def require_model(self) -> HeaterModel:
        if self.model is None:
            raise ApiError(503, "MODEL_NOT_READY", "모델 학습이 아직 완료되지 않았습니다.", {"bootstrapError": self.bootstrap_error})
        return self.model

    def current_state(self) -> tuple[HeaterState, str]:
        values, source, _ = latest_plant_values(self.settings.historian_url, self.settings.sim_url, self.settings.http_timeout_s)
        if "H-101.O2" not in values:
            return HeaterState.defaults(), "default"
        return HeaterState.from_tags(values), source

    def recommend(self, state: HeaterState | None = None, source: str | None = None) -> dict[str, Any]:
        model = self.require_model()
        if state is None:
            state, source = self.current_state()
        optimum = optimize_o2(model, CO_MAX_PPM, O2_MIN)
        self.last_solver = optimum.solver
        document = build_recommendation(model, state, optimum, source or "request")
        RECOMMENDATIONS.labels(document["source"]).inc()
        SAVING_GAUGE.set(document["savings"]["fuelPct"])
        return document

    def status(self) -> dict[str, Any]:
        model = self.model
        return {
            "model": MODEL_NAME,
            "version": model.version if model else None,
            "trainedAt": model.trained_at if model else None,
            "metrics": dict(model.metrics) if model else {},
            "dataSource": model.params.get("dataSource") if model else None,
            "coefficients": {
                "knotO2": model.knot,
                "intercept": round(model.intercept, 4),
                "leanSlope": round(model.lean_slope, 4),
                "richCurvature": round(model.rich_curvature, 4),
                "flueCoefficient": round(model.flue_coefficient, 4),
                "coKnotO2": model.co_knot,
                "coBase": round(model.co_base, 3),
                "coCurvature": round(model.co_curvature, 3),
            }
            if model
            else {},
            "constraints": {"coMaxPpm": CO_MAX_PPM, "o2Min": O2_MIN},
            "solver": self.last_solver,
            "ready": model is not None,
            "candidateVersion": model_version_label(MODEL_NAME, self.candidate.version) if self.candidate else None,
            "bootstrapError": self.bootstrap_error,
        }
