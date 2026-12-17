from dataclasses import dataclass
from typing import Protocol

import cv2
import numpy as np

HELMET_CLASS_NAMES = frozenset({"helmet", "hardhat", "hard_hat", "hard-hat", "safety_helmet"})
NO_HELMET_CLASS_NAMES = frozenset({"no_helmet", "no-helmet", "no_hardhat", "no-hardhat", "head"})
VEST_CLASS_NAMES = frozenset({"vest", "safety_vest", "safety-vest", "hi_vis", "hi-vis"})
NO_VEST_CLASS_NAMES = frozenset({"no_vest", "no-vest", "no_safety_vest", "no-safety vest", "no-safety-vest"})


@dataclass(frozen=True)
class AttributeJudgement:
    present: bool
    confidence: float
    region: list[int]
    evidence: float
    method: str


@dataclass(frozen=True)
class PpeJudgement:
    helmet: AttributeJudgement
    vest: AttributeJudgement


class PpeClassifier(Protocol):
    name: str

    def classify(self, image: np.ndarray, persons: list[list[int]]) -> list[PpeJudgement]: ...


def head_region(bbox: list[int], width: int, height: int) -> list[int]:
    x, y, w, h = bbox
    return _clip([x + int(0.25 * w), y, int(0.5 * w), max(1, int(0.18 * h))], width, height)


def torso_region(bbox: list[int], width: int, height: int) -> list[int]:
    x, y, w, h = bbox
    return _clip([x + int(0.2 * w), y + int(0.22 * h), int(0.6 * w), max(1, int(0.28 * h))], width, height)


def _clip(region: list[int], width: int, height: int) -> list[int]:
    x, y, w, h = region
    x0 = min(max(0, x), width - 1)
    y0 = min(max(0, y), height - 1)
    x1 = min(max(x0 + 1, x + w), width)
    y1 = min(max(y0 + 1, y + h), height)
    return [x0, y0, x1 - x0, y1 - y0]


def _crop_hsv(image: np.ndarray, region: list[int]) -> np.ndarray:
    x, y, w, h = region
    return cv2.cvtColor(image[y : y + h, x : x + w], cv2.COLOR_BGR2HSV)


def helmet_pixel_ratio(image: np.ndarray, region: list[int]) -> float:
    hsv = _crop_hsv(image, region)
    hue, saturation, value = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    white = (saturation < 45) & (value > 185)
    vivid = (saturation >= 150) & (value >= 150)
    helmet_hues = ((hue >= 18) & (hue <= 35)) | (hue <= 17) | (hue >= 170) | ((hue >= 100) & (hue <= 125))
    mask = white | (vivid & helmet_hues)
    return float(mask.mean()) if mask.size else 0.0


def vest_pixel_ratio(image: np.ndarray, region: list[int]) -> float:
    hsv = _crop_hsv(image, region)
    hue, saturation, value = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    lime_yellow = (hue >= 25) & (hue <= 50) & (saturation >= 150) & (value >= 150)
    orange = (hue >= 5) & (hue <= 20) & (saturation >= 170) & (value >= 170)
    mask = lime_yellow | orange
    return float(mask.mean()) if mask.size else 0.0


def _confidence(ratio: float, threshold: float) -> float:
    if ratio >= threshold:
        margin = min(1.0, (ratio - threshold) / max(threshold, 1e-6))
    else:
        margin = min(1.0, (threshold - ratio) / max(threshold, 1e-6))
    return round(0.55 + 0.42 * margin, 2)


class HsvHeuristicClassifier:
    name = "hsv-heuristic"

    def __init__(self, helmet_ratio: float = 0.18, vest_ratio: float = 0.15) -> None:
        self.helmet_ratio = helmet_ratio
        self.vest_ratio = vest_ratio

    def judge(self, image: np.ndarray, bbox: list[int]) -> PpeJudgement:
        height, width = image.shape[:2]
        head = head_region(bbox, width, height)
        torso = torso_region(bbox, width, height)
        helmet_ratio = helmet_pixel_ratio(image, head)
        vest_ratio = vest_pixel_ratio(image, torso)
        return PpeJudgement(
            helmet=AttributeJudgement(
                helmet_ratio >= self.helmet_ratio,
                _confidence(helmet_ratio, self.helmet_ratio),
                head,
                round(helmet_ratio, 3),
                self.name,
            ),
            vest=AttributeJudgement(
                vest_ratio >= self.vest_ratio,
                _confidence(vest_ratio, self.vest_ratio),
                torso,
                round(vest_ratio, 3),
                self.name,
            ),
        )

    def classify(self, image: np.ndarray, persons: list[list[int]]) -> list[PpeJudgement]:
        return [self.judge(image, bbox) for bbox in persons]


def intersection_over_area(region: list[int], box: list[int]) -> float:
    rx, ry, rw, rh = region
    bx, by, bw, bh = box
    ix = max(0, min(rx + rw, bx + bw) - max(rx, bx))
    iy = max(0, min(ry + rh, by + bh) - max(ry, by))
    area = rw * rh
    return (ix * iy) / area if area else 0.0


class FineTunedPpeClassifier:
    name = "finetuned-yolo"

    def __init__(self, weights: str, fallback: HsvHeuristicClassifier, device: str = "cpu", confidence: float = 0.3) -> None:
        from ultralytics import YOLO

        self.model = YOLO(weights)
        self.weights = weights
        self.device = device
        self.confidence = confidence
        self.fallback = fallback

    def _boxes(self, image: np.ndarray) -> list[tuple[str, float, list[int]]]:
        result = self.model.predict(image, conf=self.confidence, device=self.device, verbose=False)[0]
        names = result.names
        boxes = []
        for xyxy, score, cls in zip(result.boxes.xyxy.tolist(), result.boxes.conf.tolist(), result.boxes.cls.tolist()):
            x0, y0, x1, y1 = (int(v) for v in xyxy)
            boxes.append((str(names[int(cls)]).lower(), float(score), [x0, y0, x1 - x0, y1 - y0]))
        return boxes

    def _attribute(
        self,
        boxes: list[tuple[str, float, list[int]]],
        region: list[int],
        positive: frozenset[str],
        negative: frozenset[str],
        fallback: AttributeJudgement,
    ) -> AttributeJudgement:
        best: tuple[float, bool] | None = None
        for name, score, box in boxes:
            if name not in positive and name not in negative:
                continue
            if intersection_over_area(region, box) < 0.2 and intersection_over_area(box, region) < 0.3:
                continue
            if best is None or score > best[0]:
                best = (score, name in positive)
        if best is None:
            return fallback
        return AttributeJudgement(best[1], round(best[0], 2), region, round(best[0], 3), self.name)

    def classify(self, image: np.ndarray, persons: list[list[int]]) -> list[PpeJudgement]:
        boxes = self._boxes(image)
        judgements = []
        for bbox in persons:
            heuristic = self.fallback.judge(image, bbox)
            judgements.append(
                PpeJudgement(
                    helmet=self._attribute(boxes, heuristic.helmet.region, HELMET_CLASS_NAMES, NO_HELMET_CLASS_NAMES, heuristic.helmet),
                    vest=self._attribute(boxes, heuristic.vest.region, VEST_CLASS_NAMES, NO_VEST_CLASS_NAMES, heuristic.vest),
                )
            )
        return judgements
