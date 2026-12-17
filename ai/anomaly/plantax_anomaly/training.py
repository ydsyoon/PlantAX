import time
from dataclasses import dataclass, field
from datetime import UTC, datetime

import numpy as np
import torch
from sklearn.ensemble import IsolationForest
from sklearn.metrics import roc_auc_score

from plantax_ai_common.drift import reference_profile
from plantax_ai_common.synthetic import PUMP_WARNING_PROGRESS, nominal_operation, simulate_pump
from plantax_ai_common.tags import PUMP_TAGS
from plantax_anomaly.model import (
    DEFAULT_WINDOW,
    ComponentNormalizer,
    LstmAutoEncoder,
    ModelMetadata,
    PumpAnomalyModel,
    ScoreCalibration,
    TagScaler,
    sliding_windows,
    window_features,
)
from plantax_anomaly.rul import estimate_rul_hours
from plantax_anomaly.severity import classify_severity

THRESHOLD = 0.6
CALIBRATION_NORMAL_SCORE = 0.3
CRITICAL_PROGRESS = 0.75


@dataclass
class TrainingConfig:
    seed: int = 7
    window: int = DEFAULT_WINDOW
    normal_runs: int = 6
    normal_hours: float = 24.0
    epochs: int = 12
    batch_size: int = 128
    learning_rate: float = 3e-3
    hidden_size: int = 32
    latent_size: int = 6
    train_stride: int = 2
    isolation_trees: int = 200
    degradation_hours: float = 48.0


@dataclass
class TrainingResult:
    model: PumpAnomalyModel
    metrics: dict[str, float]
    params: dict[str, float | int | str]
    reference: dict
    evaluation: dict = field(default_factory=dict)


def stack_tags(frame: dict[str, np.ndarray], tags: tuple[str, ...] = PUMP_TAGS) -> np.ndarray:
    return np.column_stack([frame[tag] for tag in tags])


def _normal_frames(config: TrainingConfig, seed_offset: int, runs: int) -> list[dict[str, np.ndarray]]:
    rng = np.random.default_rng(config.seed + seed_offset)
    profiles = ("steady", "varying", "bypass")
    frames = []
    for index in range(runs):
        frames.append(
            simulate_pump(
                config.normal_hours,
                seed=config.seed + seed_offset + index,
                noise_scale=float(rng.uniform(0.7, 2.0)),
                flow_profile=profiles[index % len(profiles)],
                drift=index % 2 == 1,
            )
        )
    return frames


def _train_autoencoder(windows: np.ndarray, config: TrainingConfig) -> tuple[LstmAutoEncoder, float]:
    torch.manual_seed(config.seed)
    autoencoder = LstmAutoEncoder(windows.shape[2], config.hidden_size, config.latent_size)
    optimizer = torch.optim.Adam(autoencoder.parameters(), lr=config.learning_rate)
    loss_function = torch.nn.MSELoss()
    tensor = torch.from_numpy(windows.astype(np.float32))
    generator = torch.Generator().manual_seed(config.seed)
    final_loss = 0.0
    autoencoder.train()
    for _ in range(config.epochs):
        order = torch.randperm(len(tensor), generator=generator)
        epoch_loss = 0.0
        for start in range(0, len(tensor), config.batch_size):
            batch = tensor[order[start : start + config.batch_size]]
            optimizer.zero_grad()
            loss = loss_function(autoencoder(batch), batch)
            loss.backward()
            optimizer.step()
            epoch_loss += loss.item() * len(batch)
        final_loss = epoch_loss / len(tensor)
    autoencoder.eval()
    return autoencoder, final_loss


def _median_raw_at_progress(model: PumpAnomalyModel, frames: list[dict[str, np.ndarray]], low: float, high: float) -> float:
    values = []
    for frame in frames:
        windows = sliding_windows(stack_tags(frame), model.window)
        progress = frame["progress"][model.window - 1 :]
        mask = (progress >= low) & (progress <= high)
        if mask.any():
            values.append(model.score_windows(windows[mask]).raw)
    return float(np.median(np.concatenate(values)))


def evaluate_degradation(model: PumpAnomalyModel, frame: dict[str, np.ndarray], rul_every: int = 5) -> dict[str, float | None]:
    windows = sliding_windows(stack_tags(frame), model.window)
    scored = model.score_windows(windows)
    end_index = np.arange(model.window - 1, len(frame["simClockH"]))
    hours = frame["simClockH"][end_index]
    progress = frame["progress"][end_index]
    failure_hits = np.nonzero(frame["progress"] >= 1.0)[0]
    failure_hour = float(frame["simClockH"][failure_hits[0]]) if len(failure_hits) else float("nan")
    first_warning = None
    first_critical = None
    rul_errors = []
    for position in range(len(end_index)):
        score = float(scored.scores[position])
        needs_rul = score >= model.metadata.threshold or position % rul_every == 0
        rul = None
        if needs_rul:
            stop = end_index[position] + 1
            rul = estimate_rul_hours(frame["simClockH"][:stop], frame["P-101.VIB"][:stop])
            if rul is not None and 0.4 <= progress[position] <= 0.95:
                rul_errors.append(abs(rul - (failure_hour - hours[position])))
        severity = classify_severity(score, model.metadata.threshold, rul)
        if severity != "NORMAL" and first_warning is None:
            first_warning = position
        if severity == "CRITICAL" and first_critical is None:
            first_critical = position
    result: dict[str, float | None] = {
        "leadTimeH": None if first_warning is None else failure_hour - float(hours[first_warning]),
        "warningProgress": None if first_warning is None else float(progress[first_warning]),
        "criticalLeadTimeH": None if first_critical is None else failure_hour - float(hours[first_critical]),
        "rulMaeH": float(np.mean(rul_errors)) if rul_errors else None,
        "scoreAtWarningProgress": float(np.median(scored.scores[(progress >= 0.36) & (progress <= 0.39)])),
    }
    return result


def false_alarm_rate(model: PumpAnomalyModel, frames: list[dict[str, np.ndarray]]) -> tuple[float, float]:
    scores = np.concatenate([model.score_windows(sliding_windows(stack_tags(frame), model.window)).scores for frame in frames])
    return float((scores >= model.metadata.threshold).mean()), float(scores.max())


def train_pump_model(config: TrainingConfig | None = None) -> TrainingResult:
    config = config or TrainingConfig()
    started = time.perf_counter()
    torch.set_num_threads(max(1, min(4, torch.get_num_threads())))
    scaler = TagScaler.from_tag_dictionary(PUMP_TAGS)
    training_frames = _normal_frames(config, 0, config.normal_runs)
    validation_frames = _normal_frames(config, 100, 3)
    training_windows = np.concatenate([sliding_windows(scaler.transform(stack_tags(frame)), config.window, config.train_stride) for frame in training_frames])
    autoencoder, final_loss = _train_autoencoder(training_windows, config)
    isolation_forest = IsolationForest(n_estimators=config.isolation_trees, random_state=config.seed, n_jobs=1)
    isolation_forest.fit(window_features(training_windows))
    metadata = ModelMetadata(window=config.window, threshold=THRESHOLD)
    provisional = PumpAnomalyModel(
        autoencoder,
        isolation_forest,
        scaler,
        ComponentNormalizer(1.0, 0.0, 1.0),
        ScoreCalibration([0.0, 1.0, 2.0], [0.0, 0.5, 0.9]),
        metadata,
    )
    validation_windows = np.concatenate([sliding_windows(stack_tags(frame), config.window) for frame in validation_frames])
    tag_errors, isolation = provisional.raw_components(validation_windows)
    normalizer = ComponentNormalizer(
        reconstruction_reference=float(np.quantile(tag_errors.sum(axis=1), 0.99)),
        isolation_median=float(np.median(isolation)),
        isolation_reference=float(np.quantile(isolation, 0.99)),
    )
    provisional.normalizer = normalizer
    raw_normal = float(np.quantile(provisional.combine(tag_errors, isolation), 0.999))
    calibration_frames = [
        simulate_pump(6.0 + config.degradation_hours + 2.0, seed=config.seed + 200 + index, degradation_start_h=6.0, degradation_duration_h=config.degradation_hours)
        for index in range(2)
    ]
    raw_warning = max(_median_raw_at_progress(provisional, calibration_frames, PUMP_WARNING_PROGRESS - 0.015, PUMP_WARNING_PROGRESS + 0.015), raw_normal * 1.2)
    raw_critical = max(_median_raw_at_progress(provisional, calibration_frames, CRITICAL_PROGRESS - 0.03, CRITICAL_PROGRESS + 0.03), raw_warning * 1.2)
    provisional.calibration = ScoreCalibration(
        [0.0, raw_normal, raw_warning, raw_critical],
        [0.0, CALIBRATION_NORMAL_SCORE, THRESHOLD, 0.9],
    )
    evaluation_frame = simulate_pump(6.0 + config.degradation_hours + 2.0, seed=config.seed + 300, degradation_start_h=6.0, degradation_duration_h=config.degradation_hours)
    evaluation_normal = [simulate_pump(24.0, seed=config.seed + 400 + index, flow_profile=profile) for index, profile in enumerate(("steady", "bypass"))]
    evaluation = evaluate_degradation(provisional, evaluation_frame)
    alarm_rate, normal_max = false_alarm_rate(provisional, evaluation_normal)
    degraded_windows = sliding_windows(stack_tags(evaluation_frame), config.window)
    degraded_progress = evaluation_frame["progress"][config.window - 1 :]
    positives = provisional.score_windows(degraded_windows[degraded_progress >= PUMP_WARNING_PROGRESS]).scores
    negatives = np.concatenate([provisional.score_windows(sliding_windows(stack_tags(frame), config.window)).scores for frame in evaluation_normal])
    auc = float(roc_auc_score(np.concatenate([np.zeros(len(negatives)), np.ones(len(positives))]), np.concatenate([negatives, positives])))
    elapsed = time.perf_counter() - started
    metrics = {
        "auc": auc,
        "falseAlarmRate": alarm_rate,
        "normalMaxScore": normal_max,
        "leadTimeH": evaluation["leadTimeH"] if evaluation["leadTimeH"] is not None else 0.0,
        "warningProgress": evaluation["warningProgress"] if evaluation["warningProgress"] is not None else 1.0,
        "criticalLeadTimeH": evaluation["criticalLeadTimeH"] if evaluation["criticalLeadTimeH"] is not None else 0.0,
        "rulMaeH": evaluation["rulMaeH"] if evaluation["rulMaeH"] is not None else -1.0,
        "aeFinalLoss": final_loss,
        "trainSeconds": elapsed,
    }
    params = {
        "window": config.window,
        "epochs": config.epochs,
        "hiddenSize": config.hidden_size,
        "latentSize": config.latent_size,
        "learningRate": config.learning_rate,
        "isolationTrees": config.isolation_trees,
        "trainingWindows": int(len(training_windows)),
        "tags": ",".join(PUMP_TAGS),
        "threshold": THRESHOLD,
        "seed": config.seed,
        "calibrationAnchorsRaw": ",".join(f"{value:.4f}" for value in provisional.calibration.raw_anchors),
    }
    metadata.metrics = {key: round(float(value), 4) for key, value in metrics.items()}
    metadata.params = params
    metadata.trained_at = datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
    reference = reference_profile(nominal_operation(PUMP_TAGS, seed=config.seed), PUMP_TAGS)
    reference["source"] = "nominal-operation"
    return TrainingResult(provisional, metrics, params, reference, evaluation)
