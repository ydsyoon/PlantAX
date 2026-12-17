import json
import math
from dataclasses import asdict, dataclass, field
from pathlib import Path

import numpy as np

MODEL_NAME = "heater-eff"
CO_MAX_PPM = 100.0
O2_MIN = 1.5
O2_MAX = 6.0


@dataclass
class HeaterModel:
    knot: float
    intercept: float
    lean_slope: float
    rich_curvature: float
    flue_coefficient: float
    flue_intercept: float
    flue_slope: float
    co_knot: float
    co_base: float
    co_curvature: float
    version: str | None = None
    trained_at: str | None = None
    metrics: dict[str, float] = field(default_factory=dict)
    params: dict[str, float | int | str] = field(default_factory=dict)
    run_id: str | None = None

    def expected_flue(self, o2):
        return self.flue_intercept + self.flue_slope * np.asarray(o2, dtype=float)

    def efficiency(self, o2, flue_temp=None):
        o2 = np.asarray(o2, dtype=float)
        flue_residual = 0.0 if flue_temp is None else np.asarray(flue_temp, dtype=float) - self.expected_flue(o2)
        lean = np.maximum(0.0, o2 - self.knot)
        rich = np.maximum(0.0, self.knot - o2)
        result = self.intercept + self.lean_slope * lean + self.rich_curvature * rich**2 + self.flue_coefficient * flue_residual
        return float(result) if np.ndim(result) == 0 else result

    def co(self, o2):
        o2 = np.asarray(o2, dtype=float)
        result = self.co_base + self.co_curvature * np.maximum(0.0, self.co_knot - o2) ** 2
        return float(result) if np.ndim(result) == 0 else result

    def o2_floor_for_co(self, co_max: float = CO_MAX_PPM) -> float:
        if self.co_curvature <= 0.0 or co_max <= self.co_base:
            return self.co_knot if co_max <= self.co_base else O2_MIN
        return self.co_knot - math.sqrt((co_max - self.co_base) / self.co_curvature)

    @property
    def is_concave(self) -> bool:
        return self.lean_slope < 0.0 and self.rich_curvature < 0.0

    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "model.json").write_text(json.dumps(asdict(self), ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, directory: Path) -> "HeaterModel":
        return cls(**json.loads((directory / "model.json").read_text(encoding="utf-8")))

    @staticmethod
    def exists(directory: Path) -> bool:
        return (directory / "model.json").exists()


def _least_squares(design: np.ndarray, target: np.ndarray, ridge: float = 1e-6) -> np.ndarray:
    gram = design.T @ design + ridge * np.eye(design.shape[1])
    return np.linalg.solve(gram, design.T @ target)


def fit_heater_model(o2: np.ndarray, flue_temp: np.ndarray, efficiency: np.ndarray, co: np.ndarray) -> tuple[HeaterModel, dict[str, float]]:
    o2 = np.asarray(o2, dtype=float)
    flue_temp = np.asarray(flue_temp, dtype=float)
    efficiency = np.asarray(efficiency, dtype=float)
    co = np.asarray(co, dtype=float)
    flue_intercept, flue_slope = _least_squares(np.column_stack([np.ones_like(o2), o2]), flue_temp)
    flue_residual = flue_temp - (flue_intercept + flue_slope * o2)
    best = None
    for knot in np.arange(1.4, 3.21, 0.01):
        design = np.column_stack([np.ones_like(o2), np.maximum(0.0, o2 - knot), np.maximum(0.0, knot - o2) ** 2, flue_residual])
        coefficients = _least_squares(design, efficiency)
        error = float(np.sum((design @ coefficients - efficiency) ** 2))
        if best is None or error < best[0]:
            best = (error, float(knot), coefficients)
    _, knot, coefficients = best
    co_best = None
    for co_knot in np.arange(1.2, 2.81, 0.01):
        design = np.column_stack([np.ones_like(o2), np.maximum(0.0, co_knot - o2) ** 2])
        co_coefficients = _least_squares(design, co)
        error = float(np.sum((design @ co_coefficients - co) ** 2))
        if co_best is None or error < co_best[0]:
            co_best = (error, float(co_knot), co_coefficients)
    _, co_knot, co_coefficients = co_best
    model = HeaterModel(
        knot=round(knot, 4),
        intercept=float(coefficients[0]),
        lean_slope=float(coefficients[1]),
        rich_curvature=float(coefficients[2]),
        flue_coefficient=float(coefficients[3]),
        flue_intercept=float(flue_intercept),
        flue_slope=float(flue_slope),
        co_knot=round(co_knot, 4),
        co_base=float(co_coefficients[0]),
        co_curvature=float(co_coefficients[1]),
    )
    residual = efficiency - model.efficiency(o2, flue_temp)
    co_residual = co - model.co(o2)
    metrics = {
        "rmse": float(np.sqrt(np.mean(residual**2))),
        "r2": float(1.0 - np.sum(residual**2) / np.sum((efficiency - efficiency.mean()) ** 2)),
        "coRmse": float(np.sqrt(np.mean(co_residual**2))),
        "knotO2": model.knot,
        "coKnotO2": model.co_knot,
        "o2FloorForCo": model.o2_floor_for_co(),
    }
    return model, metrics
