import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

import numpy as np

log = logging.getLogger(__name__)

PERSON_CLASS_ID = 0


@dataclass(frozen=True)
class PersonDetection:
    bbox: list[int]
    confidence: float
    source: str


class PersonDetector(Protocol):
    name: str

    @property
    def available(self) -> bool: ...

    def detect(self, image: np.ndarray) -> list[PersonDetection]: ...

    def describe(self) -> dict: ...


class DetectorUnavailable(RuntimeError):
    pass


class YoloPersonDetector:
    name = "yolo26n"

    def __init__(self, weights: str, device: str = "cpu", confidence: float = 0.35, image_size: int = 640) -> None:
        self.weights = weights
        self.device = device
        self.confidence = confidence
        self.image_size = image_size
        self._model = None
        self._error: str | None = None
        self._lock = threading.Lock()

    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            try:
                from ultralytics import YOLO

                weights_path = Path(self.weights)
                if weights_path.parent != Path("."):
                    weights_path.parent.mkdir(parents=True, exist_ok=True)
                self._model = YOLO(str(weights_path))
                self._error = None
                log.info("loaded %s from %s", self.name, self.weights)
            except Exception as error:
                self._error = str(error)
                log.error("could not load YOLO weights %s: %s", self.weights, error)

    @property
    def available(self) -> bool:
        if self._model is None and self._error is None:
            self.load()
        return self._model is not None

    def detect(self, image: np.ndarray) -> list[PersonDetection]:
        if not self.available:
            raise DetectorUnavailable(self._error or "detector not loaded")
        result = self._model.predict(
            image,
            classes=[PERSON_CLASS_ID],
            conf=self.confidence,
            imgsz=self.image_size,
            device=self.device,
            verbose=False,
        )[0]
        detections = []
        for xyxy, score in zip(result.boxes.xyxy.tolist(), result.boxes.conf.tolist()):
            x0, y0, x1, y1 = (int(round(v)) for v in xyxy)
            detections.append(PersonDetection([x0, y0, x1 - x0, y1 - y0], round(float(score), 3), self.name))
        return detections

    def describe(self) -> dict:
        return {
            "name": self.name,
            "weights": self.weights,
            "device": self.device,
            "loaded": self._model is not None,
            "error": self._error,
            "confidenceThreshold": self.confidence,
        }


class DisabledDetector:
    name = "disabled"

    @property
    def available(self) -> bool:
        return False

    def detect(self, image: np.ndarray) -> list[PersonDetection]:
        raise DetectorUnavailable("DETECTOR_ENABLED=false")

    def describe(self) -> dict:
        return {"name": self.name, "weights": None, "device": None, "loaded": False, "error": "disabled"}
