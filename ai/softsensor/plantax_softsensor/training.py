import time
from dataclasses import dataclass
from datetime import UTC, datetime

import lightgbm as lgb
import numpy as np

from plantax_ai_common.drift import reference_profile
from plantax_ai_common.synthetic import nominal_operation, simulate_column
from plantax_ai_common.tags import SOFTSENSOR_FEATURE_TAGS
from plantax_softsensor.model import TARGET, SoftSensorMetadata, SoftSensorModel


@dataclass
class TrainingConfig:
    seed: int = 11
    samples: int = 6000
    holdout_fraction: float = 0.2
    calibration_fraction: float = 0.25
    estimators: int = 500
    learning_rate: float = 0.05
    num_leaves: int = 15
    min_child_samples: int = 20
    lower_quantile: float = 0.05
    upper_quantile: float = 0.95


@dataclass
class TrainingResult:
    model: SoftSensorModel
    metrics: dict[str, float]
    params: dict[str, float | int | str]
    reference: dict


def _booster(features: np.ndarray, target: np.ndarray, config: TrainingConfig, objective: str, alpha: float | None = None) -> lgb.Booster:
    params = {
        "objective": objective,
        "learning_rate": config.learning_rate,
        "num_leaves": config.num_leaves,
        "min_child_samples": config.min_child_samples,
        "feature_fraction": 0.9,
        "bagging_fraction": 0.9,
        "bagging_freq": 1,
        "seed": config.seed,
        "num_threads": 2,
        "verbose": -1,
    }
    if alpha is not None:
        params["alpha"] = alpha
    return lgb.train(params, lgb.Dataset(features, target, feature_name=[tag.replace(".", "_") for tag in SOFTSENSOR_FEATURE_TAGS]), num_boost_round=config.estimators)


def train_softsensor(config: TrainingConfig | None = None) -> TrainingResult:
    config = config or TrainingConfig()
    started = time.perf_counter()
    frame = simulate_column(config.samples, seed=config.seed)
    features = np.column_stack([frame[tag] for tag in SOFTSENSOR_FEATURE_TAGS])
    target = frame["NAPHTHA_T95"]
    order = np.random.default_rng(config.seed).permutation(len(target))
    holdout_size = int(len(target) * config.holdout_fraction)
    holdout, train = order[:holdout_size], order[holdout_size:]
    calibration_size = int(len(train) * config.calibration_fraction)
    calibration, fit = train[:calibration_size], train[calibration_size:]
    point = _booster(features[train], target[train], config, "regression")
    lower = _booster(features[fit], target[fit], config, "quantile", config.lower_quantile)
    upper = _booster(features[fit], target[fit], config, "quantile", config.upper_quantile)
    medians = {tag: float(np.median(features[train, index])) for index, tag in enumerate(SOFTSENSOR_FEATURE_TAGS)}
    interval_level = config.upper_quantile - config.lower_quantile
    conformity = np.maximum(lower.predict(features[calibration]) - target[calibration], target[calibration] - upper.predict(features[calibration]))
    quantile_level = min(1.0, interval_level * (1.0 + 1.0 / max(len(calibration), 1)))
    adjustment = float(np.quantile(conformity, quantile_level))
    metadata = SoftSensorMetadata(medians=medians, interval_level=interval_level, interval_adjustment=adjustment)
    model = SoftSensorModel(point, lower, upper, metadata)
    predicted, predicted_lo, predicted_hi = model.predict_matrix(features[holdout])
    actual = target[holdout]
    residual = actual - predicted
    bypass = frame["bypass"][holdout]
    metrics = {
        "mape": float(np.mean(np.abs(residual / actual)) * 100.0),
        "rmse": float(np.sqrt(np.mean(residual**2))),
        "mae": float(np.mean(np.abs(residual))),
        "r2": float(1.0 - np.sum(residual**2) / np.sum((actual - actual.mean()) ** 2)),
        "ciCoverage": float(np.mean((actual >= predicted_lo) & (actual <= predicted_hi))),
        "ciMeanWidth": float(np.mean(predicted_hi - predicted_lo)),
        "mapeBypass": float(np.mean(np.abs(residual[bypass] / actual[bypass])) * 100.0) if bypass.any() else 0.0,
        "trainSeconds": time.perf_counter() - started,
    }
    params = {
        "samples": config.samples,
        "holdoutFraction": config.holdout_fraction,
        "estimators": config.estimators,
        "learningRate": config.learning_rate,
        "numLeaves": config.num_leaves,
        "quantiles": f"{config.lower_quantile},{config.upper_quantile}",
        "conformalAdjustment": round(adjustment, 4),
        "features": ",".join(SOFTSENSOR_FEATURE_TAGS),
        "target": TARGET,
        "seed": config.seed,
    }
    metadata.metrics = {key: round(value, 4) for key, value in metrics.items()}
    metadata.params = params
    metadata.trained_at = datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
    reference = reference_profile(nominal_operation(SOFTSENSOR_FEATURE_TAGS, seed=config.seed), SOFTSENSOR_FEATURE_TAGS)
    reference["source"] = "nominal-operation"
    return TrainingResult(model, metrics, params, reference)
