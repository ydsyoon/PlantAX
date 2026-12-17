import asyncio
import json
import logging
import os
import threading
import time
from collections import deque
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

from prometheus_client import Counter, Gauge

from plantax_ai_common.kafka_io import KafkaJsonProducer
from plantax_ai_common.mlflow_registry import CHALLENGER_ALIAS, PRODUCTION_ALIAS, ModelRegistry, model_version_label
from plantax_ai_common.model_store import ACTIVE, CANDIDATE, ModelStore
from plantax_ai_common.settings import Settings
from plantax_ai_common.sparkplug import TagCache, parse_sparkplug
from plantax_ai_common.web import ApiError
from plantax_softsensor.model import MODEL_NAME, TARGET, UNIT, SoftSensorModel
from plantax_softsensor.training import TrainingConfig, TrainingResult, train_softsensor

logger = logging.getLogger(__name__)

SOFTSENSOR_TOPIC = "prod.softsensor"
EXPERIMENT = "plantax-softsensor"
MIN_FEATURE_COVERAGE = 0.8
MAX_CACHE_AGE_S = 60.0

PREDICTION_GAUGE = Gauge("plantax_softsensor_t95", "Latest naphtha T95 estimate")
PREDICTIONS_PUBLISHED = Counter("plantax_softsensor_predictions_total", "prod.softsensor predictions emitted")


@dataclass
class Candidate:
    model: SoftSensorModel
    version: int
    reference: dict


class SoftSensorService:
    def __init__(self, settings: Settings, registry: ModelRegistry | None = None, training_config: TrainingConfig | None = None) -> None:
        self.settings = settings
        self.registry = registry or ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir)
        self.training_config = training_config or TrainingConfig()
        self.store = ModelStore(Path(settings.model_dir) / "softsensor")
        self.publish_interval_s = float(os.environ.get("PLANTAX_SOFTSENSOR_INTERVAL_S", "10"))
        self.model: SoftSensorModel | None = None
        self.reference: dict | None = None
        self.candidate: Candidate | None = None
        self.cache = TagCache()
        self.latest: dict[str, Any] | None = None
        self.history: deque[dict[str, Any]] = deque(maxlen=2000)
        self.producer: KafkaJsonProducer | None = None
        self.training_lock = threading.Lock()
        self.bootstrap_error: str | None = None

    def ensure_model(self) -> None:
        active = self.store.path(ACTIVE)
        try:
            if SoftSensorModel.exists(active):
                self.model = SoftSensorModel.load(active)
                reference_path = active / "reference_profile.json"
                if reference_path.exists():
                    self.reference = json.loads(reference_path.read_text(encoding="utf-8"))
                return
            if self.settings.train_on_startup:
                self.train(promote=True)
        except Exception as error:
            self.bootstrap_error = f"{type(error).__name__}: {error}"
            logger.exception("softsensor bootstrap failed")

    def install_model(self, result: TrainingResult, version: int) -> None:
        result.model.metadata.version = model_version_label(MODEL_NAME, version)
        self.model = result.model
        self.reference = result.reference

    def train(self, promote: bool = True, seed: int | None = None) -> dict[str, Any]:
        if not self.training_lock.acquire(blocking=False):
            raise ApiError(409, "TRAINING_IN_PROGRESS", "재학습이 이미 진행 중입니다.")
        try:
            config = replace(self.training_config, seed=seed) if seed is not None else self.training_config
            result = train_softsensor(config)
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
                tags={"plantax.service": "ai-softsensor", "plantax.target": TARGET},
                extra_json_artifacts={"reference_profile.json": result.reference},
            )
            version = self.store.next_local_version(registered.version)
            result.model.metadata.version = model_version_label(MODEL_NAME, version)
            result.model.metadata.run_id = registered.run_id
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
                "trainedAt": result.model.metadata.trained_at,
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

    def require_model(self) -> SoftSensorModel:
        if self.model is None:
            raise ApiError(503, "MODEL_NOT_READY", "모델 학습이 아직 완료되지 않았습니다.", {"bootstrapError": self.bootstrap_error})
        return self.model

    def predict(self, values: dict[str, float]) -> dict[str, Any]:
        model = self.require_model()
        prediction = model.predict(values)
        return {
            "value": prediction.value,
            "ciLo": prediction.ci_lo,
            "ciHi": prediction.ci_hi,
            "shap": prediction.shap,
            "modelVersion": model.metadata.version,
            "imputedTags": prediction.imputed,
        }

    def ingest_record(self, key: str | None, value: bytes | None) -> None:
        self.cache.apply(parse_sparkplug(value, key))

    async def handle_record(self, key: str | None, value: bytes | None) -> None:
        self.ingest_record(key, value)

    async def handle_snapshot(self, snapshot: dict) -> None:
        return None

    def estimate_from_cache(self, now_ms: int | None = None) -> dict[str, Any] | None:
        model = self.model
        if model is None:
            return None
        age = self.cache.seconds_since_update()
        if age is None or age > MAX_CACHE_AGE_S:
            return None
        values = self.cache.values()
        present = [tag for tag in model.features if tag in values]
        if len(present) < MIN_FEATURE_COVERAGE * len(model.features):
            return None
        prediction = model.predict(values)
        document = {
            "ts": now_ms if now_ms is not None else int(time.time() * 1000),
            "simClockH": self.cache.sim_clock_h,
            "unit": UNIT,
            "target": TARGET,
            "value": prediction.value,
            "ciLo": prediction.ci_lo,
            "ciHi": prediction.ci_hi,
            "modelVersion": model.metadata.version,
            "shap": prediction.shap,
        }
        self.latest = document
        self.history.append(document)
        PREDICTION_GAUGE.set(prediction.value)
        return document

    async def publish_once(self) -> dict[str, Any] | None:
        document = await asyncio.to_thread(self.estimate_from_cache)
        if document is not None:
            PREDICTIONS_PUBLISHED.inc()
            if self.producer is not None:
                await self.producer.send_json(SOFTSENSOR_TOPIC, UNIT, document)
        return document

    async def publish_loop(self, stop_event: asyncio.Event) -> None:
        while not stop_event.is_set():
            try:
                await self.publish_once()
            except Exception:
                logger.exception("softsensor publish failed")
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=self.publish_interval_s)
            except TimeoutError:
                pass

    def status(self) -> dict[str, Any]:
        model = self.model
        metadata = model.metadata if model is not None else None
        return {
            "model": MODEL_NAME,
            "version": metadata.version if metadata else None,
            "target": TARGET,
            "unit": UNIT,
            "trainedAt": metadata.trained_at if metadata else None,
            "metrics": dict(metadata.metrics) if metadata else {},
            "features": list(metadata.features) if metadata else [],
            "intervalLevel": metadata.interval_level if metadata else None,
            "ready": model is not None,
            "publishIntervalS": self.publish_interval_s,
            "candidateVersion": model_version_label(MODEL_NAME, self.candidate.version) if self.candidate else None,
            "bootstrapError": self.bootstrap_error,
        }
