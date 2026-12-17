import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

import lightgbm as lgb
import numpy as np
import shap

from plantax_ai_common.tags import SOFTSENSOR_FEATURE_TAGS

MODEL_NAME = "softsensor-t95"
TARGET = "NAPHTHA_T95"
UNIT = "CDU-1"
TOP_CONTRIBUTIONS = 5


@dataclass
class SoftSensorMetadata:
    model: str = MODEL_NAME
    version: str | None = None
    trained_at: str | None = None
    features: list[str] = field(default_factory=lambda: list(SOFTSENSOR_FEATURE_TAGS))
    medians: dict[str, float] = field(default_factory=dict)
    interval_level: float = 0.9
    interval_adjustment: float = 0.0
    metrics: dict[str, float] = field(default_factory=dict)
    params: dict[str, float | int | str] = field(default_factory=dict)
    run_id: str | None = None


@dataclass
class Prediction:
    value: float
    ci_lo: float
    ci_hi: float
    shap: list[dict[str, float | str]]
    imputed: list[str]


class SoftSensorModel:
    def __init__(self, point: lgb.Booster, lower: lgb.Booster, upper: lgb.Booster, metadata: SoftSensorMetadata) -> None:
        self.point = point
        self.lower = lower
        self.upper = upper
        self.metadata = metadata
        self._explainer: shap.TreeExplainer | None = None

    @property
    def features(self) -> list[str]:
        return self.metadata.features

    def explainer(self) -> shap.TreeExplainer:
        if self._explainer is None:
            self._explainer = shap.TreeExplainer(self.point)
        return self._explainer

    def matrix(self, rows: list[dict[str, float]]) -> tuple[np.ndarray, list[list[str]]]:
        matrix = np.empty((len(rows), len(self.features)))
        imputed_per_row = []
        for row_index, row in enumerate(rows):
            imputed = []
            for column, tag in enumerate(self.features):
                value = row.get(tag)
                if value is None or not np.isfinite(value):
                    value = self.metadata.medians[tag]
                    imputed.append(tag)
                matrix[row_index, column] = value
            imputed_per_row.append(imputed)
        return matrix, imputed_per_row

    def predict_matrix(self, matrix: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        value = self.point.predict(matrix)
        adjustment = self.metadata.interval_adjustment
        lower = np.minimum(self.lower.predict(matrix) - adjustment, value)
        upper = np.maximum(self.upper.predict(matrix) + adjustment, value)
        return value, lower, upper

    def predict(self, values: dict[str, float]) -> Prediction:
        matrix, imputed = self.matrix([values])
        value, lower, upper = self.predict_matrix(matrix)
        contributions = np.asarray(self.explainer().shap_values(matrix))[0]
        order = np.argsort(-np.abs(contributions))[:TOP_CONTRIBUTIONS]
        shap_items = [{"tag": self.features[index], "value": round(float(contributions[index]), 2)} for index in order]
        return Prediction(round(float(value[0]), 2), round(float(lower[0]), 2), round(float(upper[0]), 2), shap_items, imputed[0])

    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        self.point.save_model(str(directory / "point.txt"))
        self.lower.save_model(str(directory / "quantile_lo.txt"))
        self.upper.save_model(str(directory / "quantile_hi.txt"))
        (directory / "model.json").write_text(json.dumps(asdict(self.metadata), ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, directory: Path) -> "SoftSensorModel":
        metadata = SoftSensorMetadata(**json.loads((directory / "model.json").read_text(encoding="utf-8")))
        return cls(
            lgb.Booster(model_file=str(directory / "point.txt")),
            lgb.Booster(model_file=str(directory / "quantile_lo.txt")),
            lgb.Booster(model_file=str(directory / "quantile_hi.txt")),
            metadata,
        )

    @staticmethod
    def exists(directory: Path) -> bool:
        return (directory / "model.json").exists() and (directory / "point.txt").exists()
