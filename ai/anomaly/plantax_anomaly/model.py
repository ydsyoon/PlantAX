import json
from dataclasses import asdict, dataclass, field
from pathlib import Path

import joblib
import numpy as np
import torch
from sklearn.ensemble import IsolationForest
from torch import nn

from plantax_ai_common.tags import PUMP_TAGS, TAG_SPECS

MODEL_NAME = "pump-anomaly"
EQUIPMENT_ID = "P-101"
DEFAULT_WINDOW = 30
FLOW_HALF_WIDTH = 50.0


class LstmAutoEncoder(nn.Module):
    def __init__(self, feature_count: int, hidden_size: int = 32, latent_size: int = 6) -> None:
        super().__init__()
        self.encoder = nn.LSTM(feature_count, hidden_size, batch_first=True)
        self.to_latent = nn.Linear(hidden_size, latent_size)
        self.from_latent = nn.Linear(latent_size, hidden_size)
        self.decoder = nn.LSTM(hidden_size, hidden_size, batch_first=True)
        self.output = nn.Linear(hidden_size, feature_count)

    def forward(self, windows: torch.Tensor) -> torch.Tensor:
        _, (hidden, _) = self.encoder(windows)
        latent = torch.tanh(self.to_latent(hidden[-1]))
        repeated = self.from_latent(latent).unsqueeze(1).repeat(1, windows.size(1), 1)
        decoded, _ = self.decoder(repeated)
        return self.output(decoded)


@dataclass
class TagScaler:
    tags: tuple[str, ...]
    centers: list[float]
    scales: list[float]

    @classmethod
    def from_tag_dictionary(cls, tags: tuple[str, ...] = PUMP_TAGS) -> "TagScaler":
        centers = [TAG_SPECS[tag].center for tag in tags]
        scales = [FLOW_HALF_WIDTH if tag.endswith(".FLOW") else TAG_SPECS[tag].half_width for tag in tags]
        return cls(tuple(tags), centers, scales)

    def transform(self, values: np.ndarray) -> np.ndarray:
        return (values - np.asarray(self.centers)) / np.asarray(self.scales)


@dataclass
class ScoreCalibration:
    raw_anchors: list[float]
    score_anchors: list[float]

    def apply(self, raw: np.ndarray) -> np.ndarray:
        position = np.log1p(np.maximum(np.asarray(raw, dtype=float), 0.0))
        anchors = np.log1p(np.asarray(self.raw_anchors, dtype=float))
        last_score = self.score_anchors[-1]
        span = max(anchors[-1] - anchors[-2], 1e-9)
        inside = np.interp(position, anchors, self.score_anchors)
        beyond = last_score + (1.0 - last_score) * (1.0 - np.exp(-(position - anchors[-1]) / span))
        return np.clip(np.where(position > anchors[-1], beyond, inside), 0.0, 1.0)


@dataclass
class ComponentNormalizer:
    reconstruction_reference: float
    isolation_median: float
    isolation_reference: float
    reconstruction_weight: float = 0.7


@dataclass
class ModelMetadata:
    model: str = MODEL_NAME
    version: str | None = None
    trained_at: str | None = None
    window: int = DEFAULT_WINDOW
    threshold: float = 0.6
    metrics: dict[str, float] = field(default_factory=dict)
    params: dict[str, float | int | str] = field(default_factory=dict)
    run_id: str | None = None


@dataclass
class WindowScores:
    scores: np.ndarray
    raw: np.ndarray
    tag_errors: np.ndarray
    isolation: np.ndarray

    def contributions(self, index: int) -> np.ndarray:
        errors = self.tag_errors[index]
        total = float(errors.sum())
        if total <= 0.0:
            return np.full(len(errors), 1.0 / len(errors))
        return errors / total


def window_features(scaled_windows: np.ndarray) -> np.ndarray:
    means = scaled_windows.mean(axis=1)
    spreads = scaled_windows.std(axis=1)
    deltas = scaled_windows[:, -1, :] - scaled_windows[:, 0, :]
    return np.concatenate([means, spreads, deltas], axis=1)


def sliding_windows(values: np.ndarray, window: int, stride: int = 1) -> np.ndarray:
    if len(values) < window:
        return np.empty((0, window, values.shape[1]))
    view = np.lib.stride_tricks.sliding_window_view(values, (window, values.shape[1]))[:, 0]
    return np.ascontiguousarray(view[::stride])


class PumpAnomalyModel:
    def __init__(
        self,
        autoencoder: LstmAutoEncoder,
        isolation_forest: IsolationForest,
        scaler: TagScaler,
        normalizer: ComponentNormalizer,
        calibration: ScoreCalibration,
        metadata: ModelMetadata,
    ) -> None:
        self.autoencoder = autoencoder.eval()
        self.isolation_forest = isolation_forest
        self.scaler = scaler
        self.normalizer = normalizer
        self.calibration = calibration
        self.metadata = metadata

    @property
    def tags(self) -> tuple[str, ...]:
        return self.scaler.tags

    @property
    def window(self) -> int:
        return self.metadata.window

    def raw_components(self, windows: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        scaled = self.scaler.transform(windows).astype(np.float32)
        with torch.no_grad():
            reconstruction = self.autoencoder(torch.from_numpy(scaled)).numpy()
        tag_errors = ((scaled - reconstruction) ** 2).mean(axis=1)
        isolation = -self.isolation_forest.score_samples(window_features(scaled))
        return tag_errors, isolation

    def combine(self, tag_errors: np.ndarray, isolation: np.ndarray) -> np.ndarray:
        normalizer = self.normalizer
        reconstruction_part = tag_errors.sum(axis=1) / normalizer.reconstruction_reference
        isolation_span = max(normalizer.isolation_reference - normalizer.isolation_median, 1e-9)
        isolation_part = np.maximum(0.0, (isolation - normalizer.isolation_median) / isolation_span)
        weight = normalizer.reconstruction_weight
        return weight * reconstruction_part + (1.0 - weight) * isolation_part

    def score_windows(self, windows: np.ndarray, batch_size: int = 2048) -> WindowScores:
        tag_error_parts, isolation_parts = [], []
        for start in range(0, len(windows), batch_size):
            tag_errors, isolation = self.raw_components(windows[start : start + batch_size])
            tag_error_parts.append(tag_errors)
            isolation_parts.append(isolation)
        tag_errors = np.concatenate(tag_error_parts) if tag_error_parts else np.empty((0, len(self.tags)))
        isolation = np.concatenate(isolation_parts) if isolation_parts else np.empty(0)
        raw = self.combine(tag_errors, isolation)
        return WindowScores(self.calibration.apply(raw), raw, tag_errors, isolation)

    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        torch.save(self.autoencoder.state_dict(), directory / "lstm_autoencoder.pt")
        joblib.dump(self.isolation_forest, directory / "isolation_forest.joblib")
        architecture = {
            "feature_count": len(self.tags),
            "hidden_size": self.autoencoder.encoder.hidden_size,
            "latent_size": self.autoencoder.to_latent.out_features,
        }
        document = {
            "metadata": asdict(self.metadata),
            "scaler": asdict(self.scaler),
            "normalizer": asdict(self.normalizer),
            "calibration": asdict(self.calibration),
            "architecture": architecture,
        }
        (directory / "model.json").write_text(json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, directory: Path) -> "PumpAnomalyModel":
        document = json.loads((directory / "model.json").read_text(encoding="utf-8"))
        architecture = document["architecture"]
        autoencoder = LstmAutoEncoder(architecture["feature_count"], architecture["hidden_size"], architecture["latent_size"])
        autoencoder.load_state_dict(torch.load(directory / "lstm_autoencoder.pt", weights_only=True))
        scaler_document = document["scaler"]
        return cls(
            autoencoder,
            joblib.load(directory / "isolation_forest.joblib"),
            TagScaler(tuple(scaler_document["tags"]), scaler_document["centers"], scaler_document["scales"]),
            ComponentNormalizer(**document["normalizer"]),
            ScoreCalibration(**document["calibration"]),
            ModelMetadata(**document["metadata"]),
        )

    @staticmethod
    def exists(directory: Path) -> bool:
        return (directory / "model.json").exists() and (directory / "lstm_autoencoder.pt").exists()
