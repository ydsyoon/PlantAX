import json
import logging
import threading
import time
import uuid
from collections import deque
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import numpy as np
from prometheus_client import Counter, Gauge, Histogram

from plantax_ai_common.kafka_io import KafkaJsonProducer
from plantax_ai_common.mlflow_registry import CHALLENGER_ALIAS, PRODUCTION_ALIAS, ModelRegistry, model_version_label
from plantax_ai_common.model_store import ACTIVE, CANDIDATE, ModelStore
from plantax_ai_common.settings import Settings
from plantax_ai_common.sparkplug import SparkplugMessage, TagCache, parse_sparkplug
from plantax_ai_common.web import ApiError
from plantax_anomaly.model import EQUIPMENT_ID, MODEL_NAME, PumpAnomalyModel
from plantax_anomaly.rul import estimate_rul_hours
from plantax_anomaly.severity import NORMAL, PublishPolicy, SeverityTracker
from plantax_anomaly.training import TrainingConfig, TrainingResult, train_pump_model

logger = logging.getLogger(__name__)

ANOMALY_TOPIC = "asset.anomaly"
EXPERIMENT = "plantax-anomaly"

SCORE_GAUGE = Gauge("plantax_anomaly_score", "Latest anomaly score", ["equipment"])
EVENTS_PUBLISHED = Counter("plantax_anomaly_events_total", "asset.anomaly events emitted", ["severity"])
SAMPLES_INGESTED = Counter("plantax_anomaly_samples_total", "Pump samples ingested")
INFERENCE_SECONDS = Histogram("plantax_anomaly_inference_seconds", "Anomaly inference latency")


@dataclass
class Candidate:
    model: PumpAnomalyModel
    version: int
    reference: dict


def rounded_contributions(tags: tuple[str, ...], shares: np.ndarray) -> list[dict[str, Any]]:
    values = [round(float(share), 3) for share in shares]
    if values:
        largest = int(np.argmax(values))
        values[largest] = round(values[largest] + (1.0 - sum(values)), 3)
    ordered = sorted(zip(tags, values), key=lambda item: item[1], reverse=True)
    return [{"tag": tag, "value": value} for tag, value in ordered]


class AnomalyService:
    def __init__(
        self,
        settings: Settings,
        registry: ModelRegistry | None = None,
        training_config: TrainingConfig | None = None,
        clock=time.monotonic,
    ) -> None:
        self.settings = settings
        self.registry = registry or ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir)
        self.training_config = training_config or TrainingConfig()
        self.store = ModelStore(Path(settings.model_dir) / "anomaly")
        self.clock = clock
        self.model: PumpAnomalyModel | None = None
        self.reference: dict | None = None
        self.candidate: Candidate | None = None
        self.cache = TagCache()
        self.samples: deque[tuple[int, float, np.ndarray]] = deque(maxlen=2000)
        self.vibration_history: deque[tuple[float, float]] = deque(maxlen=20000)
        self.history: deque[dict[str, Any]] = deque(maxlen=5000)
        self.latest: dict[str, Any] | None = None
        self.policy = PublishPolicy()
        self.severity_tracker = SeverityTracker()
        self.producer: KafkaJsonProducer | None = None
        self.events_emitted = 0
        self.training_lock = threading.Lock()
        self.state_lock = threading.RLock()
        self.bootstrap_error: str | None = None

    @property
    def ready(self) -> bool:
        return self.model is not None

    def ensure_model(self) -> None:
        active = self.store.path(ACTIVE)
        try:
            if PumpAnomalyModel.exists(active):
                self.model = PumpAnomalyModel.load(active)
                reference_path = active / "reference_profile.json"
                if reference_path.exists():
                    self.reference = json.loads(reference_path.read_text(encoding="utf-8"))
                logger.info("loaded anomaly model %s", self.model.metadata.version)
                return
            if self.settings.train_on_startup:
                self.train(promote=True)
        except Exception as error:
            self.bootstrap_error = f"{type(error).__name__}: {error}"
            logger.exception("anomaly model bootstrap failed")

    def install_model(self, result: TrainingResult, version: int) -> None:
        result.model.metadata.version = model_version_label(MODEL_NAME, version)
        self.model = result.model
        self.reference = result.reference

    def train(self, promote: bool = True, seed: int | None = None) -> dict[str, Any]:
        if not self.training_lock.acquire(blocking=False):
            raise ApiError(409, "TRAINING_IN_PROGRESS", "재학습이 이미 진행 중입니다.")
        try:
            config = replace(self.training_config, seed=seed) if seed is not None else self.training_config
            result = train_pump_model(config)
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
                tags={"plantax.service": "ai-anomaly", "plantax.equipment": EQUIPMENT_ID},
                extra_json_artifacts={"reference_profile.json": result.reference, "evaluation.json": result.evaluation},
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

    def _reset_buffers(self) -> None:
        self.samples.clear()
        self.vibration_history.clear()
        self.severity_tracker.reset()

    def ingest_message(self, message: SparkplugMessage | None) -> dict[str, Any] | None:
        if message is None or not message.is_device_data:
            return None
        self.cache.apply(message)
        sim_clock = message.sim_clock_h if message.sim_clock_h is not None else self.cache.sim_clock_h
        return self._take_sample(message.timestamp, sim_clock, message.historical)

    def ingest_snapshot(self, snapshot: dict) -> dict[str, Any] | None:
        self.cache.apply_snapshot(snapshot)
        timestamp = int(snapshot.get("ts") or time.time() * 1000)
        sim_clock = snapshot.get("simClockH")
        return self._take_sample(timestamp, float(sim_clock) if sim_clock is not None else None, False)

    def ingest_record(self, key: str | None, value: bytes | None) -> dict[str, Any] | None:
        return self.ingest_message(parse_sparkplug(value, key))

    def _take_sample(self, timestamp: int, sim_clock: float | None, historical: bool) -> dict[str, Any] | None:
        model = self.model
        tags = model.tags if model is not None else ("P-101.VIB", "P-101.BRG_TEMP", "P-101.CURRENT", "P-101.FLOW")
        if not self.cache.has_all(tags):
            return None
        sim_hours = sim_clock if sim_clock is not None else timestamp / 3_600_000.0
        values = self.cache.values()
        row = np.array([values[tag] for tag in tags], dtype=float)
        with self.state_lock:
            if self.samples:
                last_hours = self.samples[-1][1]
                if sim_hours < last_hours - 0.01:
                    self._reset_buffers()
                elif sim_hours <= last_hours:
                    return None
            self.samples.append((timestamp, sim_hours, row))
            self.vibration_history.append((sim_hours, float(values["P-101.VIB"])))
            SAMPLES_INGESTED.inc()
            if model is None or len(self.samples) < model.window:
                return None
            window = np.stack([sample[2] for sample in list(self.samples)[-model.window :]])
            history = np.array(self.vibration_history)
        point = self._score(model, window, history[:, 0], history[:, 1], timestamp, sim_hours, self.severity_tracker)
        with self.state_lock:
            self.history.append(point)
            self.latest = point
        SCORE_GAUGE.labels(EQUIPMENT_ID).set(point["score"])
        if historical:
            return None
        if self.policy.evaluate(point["severity"], self.clock()):
            return self._event(point, model)
        return None

    def _score(
        self,
        model: PumpAnomalyModel,
        window: np.ndarray,
        hours: np.ndarray,
        vibration: np.ndarray,
        timestamp: int,
        sim_hours: float,
        tracker: SeverityTracker | None = None,
    ) -> dict[str, Any]:
        with INFERENCE_SECONDS.time():
            scored = model.score_windows(window[np.newaxis, :, :])
        score = float(scored.scores[0])
        rul = estimate_rul_hours(hours, vibration)
        tracker = tracker or SeverityTracker()
        tracker.threshold = model.metadata.threshold
        severity = tracker.update(score, rul)
        return {
            "equipmentId": EQUIPMENT_ID,
            "score": round(score, 3),
            "severity": severity,
            "rulHours": None if rul is None else round(rul, 1),
            "contributions": rounded_contributions(model.tags, scored.contributions(0)),
            "ts": int(timestamp),
            "simClockH": round(float(sim_hours), 4),
        }

    def _event(self, point: dict[str, Any], model: PumpAnomalyModel) -> dict[str, Any]:
        self.events_emitted += 1
        EVENTS_PUBLISHED.labels(point["severity"]).inc()
        return {
            "eventId": str(uuid.uuid4()),
            "ts": int(time.time() * 1000),
            "simClockH": point["simClockH"],
            "equipmentId": point["equipmentId"],
            "score": point["score"],
            "threshold": model.metadata.threshold,
            "severity": point["severity"],
            "rulHours": point["rulHours"],
            "contributions": point["contributions"],
            "modelVersion": model.metadata.version,
        }

    async def handle_record(self, key: str | None, value: bytes | None) -> None:
        event = self.ingest_record(key, value)
        if event is not None:
            await self.publish(event)

    async def handle_snapshot(self, snapshot: dict) -> None:
        event = self.ingest_snapshot(snapshot)
        if event is not None:
            await self.publish(event)

    async def publish(self, event: dict[str, Any]) -> None:
        if self.producer is not None:
            await self.producer.send_json(ANOMALY_TOPIC, event["equipmentId"], event)

    def score_window(self, equipment_id: str, points: list[dict[str, Any]]) -> dict[str, Any]:
        model = self.require_model()
        if equipment_id != EQUIPMENT_ID:
            raise ApiError(404, "EQUIPMENT_NOT_FOUND", f"{equipment_id} 설비의 이상탐지 모델이 없습니다.", {"supported": [EQUIPMENT_ID]})
        if not points:
            raise ApiError(422, "INVALID_WINDOW", "window가 비어 있습니다.")
        filled: dict[str, float] = {}
        rows, hours, timestamps = [], [], []
        for index, point in enumerate(points):
            filled.update({name: float(value) for name, value in (point.get("values") or {}).items()})
            missing = [tag for tag in model.tags if tag not in filled]
            if missing and index == len(points) - 1:
                raise ApiError(422, "MISSING_TAGS", "필수 태그 값이 없습니다.", {"missing": missing})
            if missing:
                continue
            timestamp = int(point.get("ts") or 0)
            rows.append([filled[tag] for tag in model.tags])
            timestamps.append(timestamp)
            sim_clock = point.get("simClockH")
            hours.append(float(sim_clock) if sim_clock is not None else timestamp / 3_600_000.0)
        matrix = np.array(rows, dtype=float)
        if len(matrix) < model.window:
            matrix = np.vstack([np.repeat(matrix[:1], model.window - len(matrix), axis=0), matrix])
        vibration = np.array([row[model.tags.index("P-101.VIB")] for row in rows])
        point = self._score(model, matrix[-model.window :], np.array(hours), vibration, timestamps[-1], hours[-1])
        point["threshold"] = model.metadata.threshold
        point["modelVersion"] = model.metadata.version
        return point

    def require_model(self) -> PumpAnomalyModel:
        if self.model is None:
            raise ApiError(503, "MODEL_NOT_READY", "모델 학습이 아직 완료되지 않았습니다.", {"bootstrapError": self.bootstrap_error})
        return self.model

    def latest_scores(self) -> list[dict[str, Any]]:
        with self.state_lock:
            return [dict(self.latest)] if self.latest is not None else []

    def score_history(self, equipment_id: str, limit: int) -> list[dict[str, Any]]:
        if equipment_id != EQUIPMENT_ID:
            return []
        with self.state_lock:
            items = list(self.history)
        return items[-limit:] if limit > 0 else []

    def status(self) -> dict[str, Any]:
        model = self.model
        metadata = model.metadata if model is not None else None
        return {
            "model": MODEL_NAME,
            "version": metadata.version if metadata else None,
            "threshold": metadata.threshold if metadata else 0.6,
            "trainedAt": metadata.trained_at if metadata else None,
            "metrics": dict(metadata.metrics) if metadata else {},
            "ready": model is not None,
            "window": metadata.window if metadata else None,
            "tags": list(model.tags) if model is not None else [],
            "candidateVersion": model_version_label(MODEL_NAME, self.candidate.version) if self.candidate else None,
            "currentSeverity": self.latest["severity"] if self.latest else NORMAL,
            "eventsEmitted": self.events_emitted,
            "bootstrapError": self.bootstrap_error,
            "kafka": self.producer.status() if self.producer is not None else {"enabled": False},
        }
