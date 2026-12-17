from dataclasses import dataclass, field

import cv2
import numpy as np

from .cameras import Camera
from .detector import PersonDetection
from .ppe import PpeClassifier, PpeJudgement

VIOLATION_NO_HELMET = "NO_HELMET"
VIOLATION_NO_VEST = "NO_VEST"
VIOLATION_RESTRICTED_ZONE = "RESTRICTED_ZONE"


@dataclass(frozen=True)
class Violation:
    violation: str
    confidence: float
    bbox: list[int]
    person_index: int

    def as_dict(self) -> dict:
        return {
            "violation": self.violation,
            "confidence": self.confidence,
            "bbox": self.bbox,
            "personIndex": self.person_index,
        }


@dataclass
class FrameAnalysis:
    width: int
    height: int
    persons: list[PersonDetection]
    judgements: list[PpeJudgement]
    violations: list[Violation] = field(default_factory=list)
    restricted_flags: list[bool] = field(default_factory=list)

    def detections(self) -> list[dict]:
        items = []
        for index, (person, judgement) in enumerate(zip(self.persons, self.judgements)):
            items.append(
                {"cls": "person", "confidence": person.confidence, "bbox": person.bbox, "personIndex": index, "source": person.source}
            )
            items.append(
                {
                    "cls": "helmet" if judgement.helmet.present else "no_helmet",
                    "confidence": judgement.helmet.confidence,
                    "bbox": judgement.helmet.region,
                    "personIndex": index,
                    "source": judgement.helmet.method,
                }
            )
            items.append(
                {
                    "cls": "vest" if judgement.vest.present else "no_vest",
                    "confidence": judgement.vest.confidence,
                    "bbox": judgement.vest.region,
                    "personIndex": index,
                    "source": judgement.vest.method,
                }
            )
        return items


def iou(left: list[int], right: list[int]) -> float:
    lx, ly, lw, lh = left
    rx, ry, rw, rh = right
    ix = max(0, min(lx + lw, rx + rw) - max(lx, rx))
    iy = max(0, min(ly + lh, ry + rh) - max(ly, ry))
    intersection = ix * iy
    union = lw * lh + rw * rh - intersection
    return intersection / union if union else 0.0


def merge_with_reference(detected: list[PersonDetection], reference: list[PersonDetection], threshold: float = 0.3) -> list[PersonDetection]:
    merged = list(detected)
    for candidate in reference:
        if all(iou(candidate.bbox, existing.bbox) < threshold for existing in detected):
            merged.append(candidate)
    return merged


def analyze(
    image: np.ndarray,
    persons: list[PersonDetection],
    classifier: PpeClassifier,
    camera: Camera | None,
) -> FrameAnalysis:
    height, width = image.shape[:2]
    judgements = classifier.classify(image, [person.bbox for person in persons]) if persons else []
    analysis = FrameAnalysis(width, height, persons, judgements)
    for index, (person, judgement) in enumerate(zip(persons, judgements)):
        if not judgement.helmet.present:
            confidence = round(person.confidence * judgement.helmet.confidence, 2)
            analysis.violations.append(Violation(VIOLATION_NO_HELMET, confidence, person.bbox, index))
        if not judgement.vest.present:
            confidence = round(person.confidence * judgement.vest.confidence, 2)
            analysis.violations.append(Violation(VIOLATION_NO_VEST, confidence, person.bbox, index))
        inside = camera is not None and camera.contains_foot_point(person.bbox, width, height)
        analysis.restricted_flags.append(inside)
        if inside:
            analysis.violations.append(Violation(VIOLATION_RESTRICTED_ZONE, round(person.confidence * 0.95, 2), person.bbox, index))
    return analysis


def draw_overlay(image: np.ndarray, analysis: FrameAnalysis, highlight: Violation | None, camera: Camera | None) -> np.ndarray:
    canvas = image.copy()
    if camera is not None:
        cv2.polylines(canvas, [camera.restricted_polygon(analysis.width, analysis.height)], True, (0, 200, 255), 2)
    violating = {violation.person_index for violation in analysis.violations}
    for index, (person, judgement) in enumerate(zip(analysis.persons, analysis.judgements)):
        x, y, w, h = person.bbox
        is_highlight = highlight is not None and highlight.person_index == index
        color = (0, 0, 255) if index in violating else (0, 200, 0)
        cv2.rectangle(canvas, (x, y), (x + w, y + h), color, 4 if is_highlight else 2)
        hx, hy, hw, hh = judgement.helmet.region
        cv2.rectangle(canvas, (hx, hy), (hx + hw, hy + hh), (255, 255, 255) if judgement.helmet.present else (0, 0, 255), 1)
        labels = ["person (meta)" if person.source == "synthetic-metadata" else f"person {person.confidence:.2f}"]
        labels.append("helmet" if judgement.helmet.present else "NO HELMET")
        labels.append("vest" if judgement.vest.present else "NO VEST")
        if index < len(analysis.restricted_flags) and analysis.restricted_flags[index]:
            labels.append("RESTRICTED")
        for line_index, label in enumerate(labels):
            text_y = max(14, y - 8 - 16 * (len(labels) - 1 - line_index))
            cv2.putText(canvas, label, (x, text_y), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 3)
            cv2.putText(canvas, label, (x, text_y), cv2.FONT_HERSHEY_SIMPLEX, 0.45, color, 1)
    if highlight is not None:
        banner = f"{highlight.violation} conf={highlight.confidence:.2f}"
        cv2.rectangle(canvas, (0, 0), (analysis.width, 26), (0, 0, 160), -1)
        cv2.putText(canvas, banner, (8, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)
    return canvas
