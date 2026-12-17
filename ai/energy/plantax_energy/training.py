import time
from dataclasses import dataclass
from datetime import UTC, datetime

import numpy as np

from plantax_ai_common.drift import reference_profile
from plantax_ai_common.http_sources import fetch_json
from plantax_ai_common.synthetic import nominal_operation, simulate_heater
from plantax_energy.model import HeaterModel, fit_heater_model

FIT_TAGS = ("H-101.O2", "H-101.FLUE_TEMP", "H-101.EFFICIENCY", "H-101.CO")
DRIFT_TAGS = ("H-101.O2", "H-101.FLUE_TEMP", "H-101.CO", "H-101.EFFICIENCY", "H-101.FUEL_FLOW", "C-101.FEED_FLOW")
MIN_HISTORIAN_ROWS = 300
MIN_O2_SPREAD = 1.0


@dataclass
class TrainingConfig:
    seed: int = 5
    hours: float = 96.0
    block_samples: int = 5
    holdout_fraction: float = 0.2
    historian_days: float = 7.0


@dataclass
class TrainingResult:
    model: HeaterModel
    metrics: dict[str, float]
    params: dict[str, float | int | str]
    reference: dict


def historian_training_rows(historian_url: str | None, days: float, timeout_s: float = 5.0) -> dict[str, np.ndarray] | None:
    if not historian_url:
        return None
    now_ms = int(time.time() * 1000)
    document = fetch_json(
        f"{historian_url}/api/historian/series",
        timeout_s,
        params={"tags": ",".join(FIT_TAGS), "from": now_ms - int(days * 86_400_000), "to": now_ms, "bucket": "1m"},
    )
    if not isinstance(document, dict) or not all(isinstance(document.get(tag), list) for tag in FIT_TAGS):
        return None
    series = [{int(point[0]): float(point[1]) for point in document[tag] if isinstance(point, list) and len(point) >= 2 and point[1] is not None} for tag in FIT_TAGS]
    shared = sorted(set.intersection(*(set(values) for values in series)))
    if len(shared) < MIN_HISTORIAN_ROWS:
        return None
    rows = {tag: np.array([values[ts] for ts in shared]) for tag, values in zip(FIT_TAGS, series)}
    spread = np.quantile(rows["H-101.O2"], 0.95) - np.quantile(rows["H-101.O2"], 0.05)
    if spread < MIN_O2_SPREAD:
        return None
    return rows


def train_heater_model(config: TrainingConfig | None = None, historian_url: str | None = None) -> TrainingResult:
    config = config or TrainingConfig()
    started = time.perf_counter()
    rows = historian_training_rows(historian_url, config.historian_days)
    source = "historian"
    if rows is None:
        frame = simulate_heater(config.hours, seed=config.seed)
        rows = {tag: frame[tag] for tag in FIT_TAGS}
        source = "synthetic"
    usable = len(rows["H-101.O2"]) // config.block_samples * config.block_samples
    rows = {tag: values[:usable].reshape(-1, config.block_samples).mean(axis=1) for tag, values in rows.items()}
    count = len(rows["H-101.O2"])
    order = np.random.default_rng(config.seed).permutation(count)
    holdout_size = int(count * config.holdout_fraction)
    holdout, train = order[:holdout_size], order[holdout_size:]
    model, fit_metrics = fit_heater_model(*(rows[tag][train] for tag in FIT_TAGS))
    predicted = model.efficiency(rows["H-101.O2"][holdout], rows["H-101.FLUE_TEMP"][holdout])
    residual = rows["H-101.EFFICIENCY"][holdout] - predicted
    metrics = {
        "rmse": float(np.sqrt(np.mean(residual**2))),
        "mae": float(np.mean(np.abs(residual))),
        "trainRmse": fit_metrics["rmse"],
        "r2": fit_metrics["r2"],
        "coRmse": fit_metrics["coRmse"],
        "knotO2": fit_metrics["knotO2"],
        "coKnotO2": fit_metrics["coKnotO2"],
        "o2FloorForCo": fit_metrics["o2FloorForCo"],
        "trainSeconds": time.perf_counter() - started,
    }
    params = {"dataSource": source, "rows": count, "holdoutFraction": config.holdout_fraction, "seed": config.seed, "blockSamples": config.block_samples, "form": "piecewise-hinge(O2)+flue-residual"}
    model.metrics = {key: round(value, 4) for key, value in metrics.items()}
    model.params = params
    model.trained_at = datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
    reference = reference_profile(nominal_operation(DRIFT_TAGS, seed=config.seed), DRIFT_TAGS)
    reference["source"] = "nominal-operation"
    return TrainingResult(model, metrics, params, reference)
