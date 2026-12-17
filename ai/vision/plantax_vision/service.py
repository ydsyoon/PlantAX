import logging
import time
import uuid

import cv2
import numpy as np

from . import metrics
from .analysis import FrameAnalysis, Violation, analyze, draw_overlay, merge_with_reference
from .cameras import CAMERAS, Camera, camera_for
from .detector import DetectorUnavailable, DisabledDetector, PersonDetection, PersonDetector, YoloPersonDetector
from .events import EventStore
from .mqtt import DisabledPublisher, EventPublisher, MqttPublisher
from .ppe import FineTunedPpeClassifier, HsvHeuristicClassifier, PpeClassifier
from .settings import Settings
from .synthetic import SCENARIOS, generate_frame

log = logging.getLogger(__name__)

METADATA_SOURCE = "synthetic-metadata"


class InvalidImage(ValueError):
    pass


def decode_image(data: bytes) -> np.ndarray:
    if not data:
        raise InvalidImage("empty image")
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise InvalidImage("unsupported or corrupt image")
    return image


class VisionService:
    def __init__(
        self,
        settings: Settings,
        detector: PersonDetector,
        classifier: PpeClassifier,
        publisher: EventPublisher,
        events: EventStore,
    ) -> None:
        self.settings = settings
        self.detector = detector
        self.classifier = classifier
        self.publisher = publisher
        self.events = events

    @classmethod
    def from_settings(cls, settings: Settings) -> "VisionService":
        detector: PersonDetector
        if settings.detector_enabled:
            detector = YoloPersonDetector(settings.yolo_weights, settings.yolo_device, settings.person_confidence)
        else:
            detector = DisabledDetector()
        heuristic = HsvHeuristicClassifier(settings.helmet_ratio, settings.vest_ratio)
        classifier: PpeClassifier = heuristic
        if settings.ppe_weights:
            try:
                classifier = FineTunedPpeClassifier(settings.ppe_weights, heuristic, settings.yolo_device)
            except Exception as error:
                log.error("PPE_WEIGHTS %s could not be loaded, using HSV heuristic: %s", settings.ppe_weights, error)
        publisher: EventPublisher
        if settings.mqtt_enabled:
            publisher = MqttPublisher(settings.mqtt_host, settings.mqtt_port, settings.mqtt_client_id)
        else:
            publisher = DisabledPublisher()
        return cls(settings, detector, classifier, publisher, EventStore(settings.snapshot_dir, settings.max_events))

    def warm_up(self) -> None:
        if self.detector.available:
            try:
                self.detector.detect(np.zeros((64, 64, 3), dtype=np.uint8))
            except Exception as error:
                log.warning("detector warm-up failed: %s", error)

    def _detect_persons(self, image: np.ndarray) -> list[PersonDetection]:
        try:
            return self.detector.detect(image)
        except DetectorUnavailable:
            raise
        except Exception as error:
            log.error("person detection failed: %s", error)
            raise DetectorUnavailable(str(error)) from error

    def detect(self, image_bytes: bytes, camera_id: str | None = None) -> dict:
        image = decode_image(image_bytes)
        started = time.perf_counter()
        persons = self._detect_persons(image)
        camera = camera_for(camera_id) if camera_id else None
        analysis = analyze(image, persons, self.classifier, camera)
        metrics.INFERENCE_SECONDS.observe(time.perf_counter() - started)
        metrics.FRAMES.labels(endpoint="detect", person_source=self.detector.name).inc()
        return {
            "detections": analysis.detections(),
            "violations": [violation.as_dict() for violation in analysis.violations],
            "imageSize": [analysis.width, analysis.height],
            "personDetector": self.detector.name,
            "ppeClassifier": self.classifier.name,
            "modelVersion": self.settings.resolved_model_version,
        }

    def _event(self, camera: Camera, violation: Violation, image: np.ndarray, analysis: FrameAnalysis) -> dict:
        event_id = str(uuid.uuid4())
        snapshot = draw_overlay(image, analysis, violation, camera)
        self.events.save_snapshot(event_id, snapshot)
        payload = {
            "eventId": event_id,
            "ts": int(time.time() * 1000),
            "cameraId": camera.camera_id,
            "zone": camera.zone,
            "violation": violation.violation,
            "confidence": violation.confidence,
            "bbox": [int(value) for value in violation.bbox],
            "snapshotUrl": f"/api/ai/vision/snapshots/{event_id}.jpg",
            "modelVersion": self.settings.resolved_model_version,
        }
        published = self.publisher.publish(camera.camera_id, payload)
        metrics.MQTT_PUBLISHED.labels(result="ok" if published else "skipped").inc()
        metrics.VIOLATIONS.labels(camera_id=camera.camera_id, violation=violation.violation).inc()
        stored = dict(payload, published=published)
        self.events.add(stored)
        return stored

    def simulate(self, camera_id: str, zone: str | None, scenario: str) -> dict:
        camera = camera_for(camera_id, zone)
        image, metadata = generate_frame(camera.camera_id, scenario, camera.zone)
        started = time.perf_counter()
        reference = [PersonDetection(person.bbox, 1.0, METADATA_SOURCE) for person in metadata.persons]
        detector_error = None
        try:
            detected = self._detect_persons(image)
        except DetectorUnavailable as error:
            detected = []
            detector_error = str(error)
        persons = merge_with_reference(detected, reference)
        analysis = analyze(image, persons, self.classifier, camera)
        metrics.INFERENCE_SECONDS.observe(time.perf_counter() - started)
        yolo_count = sum(1 for person in persons if person.source != METADATA_SOURCE)
        source = "mixed" if yolo_count and yolo_count < len(persons) else (self.detector.name if yolo_count else METADATA_SOURCE)
        metrics.FRAMES.labels(endpoint="simulate", person_source=source).inc()
        events = [self._event(camera, violation, image, analysis) for violation in analysis.violations]
        return {
            "cameraId": camera.camera_id,
            "zone": camera.zone,
            "scenario": metadata.scenario,
            "personSource": source,
            "personCounts": {"detector": yolo_count, "metadata": len(persons) - yolo_count},
            "detectorError": detector_error,
            "detections": analysis.detections(),
            "violations": events,
            "groundTruth": metadata.as_dict()["persons"],
        }

    def sample_jpeg(self, camera_id: str, scenario: str) -> bytes:
        image, _ = generate_frame(camera_id, scenario)
        ok, encoded = cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 90])
        if not ok:
            raise RuntimeError("jpeg encoding failed")
        return encoded.tobytes()

    def status(self) -> dict:
        mqtt = self.publisher.describe()
        metrics.MQTT_CONNECTED.set(1 if mqtt.get("connected") else 0)
        per_camera = self.events.per_camera()
        cameras = []
        for camera in CAMERAS.values():
            summary = per_camera.get(camera.camera_id, {"events": 0, "lastEventTs": None})
            cameras.append({"cameraId": camera.camera_id, "zone": camera.zone, "equipment": camera.equipment, **summary})
        return {
            "model": "yolo26n",
            "modelVersion": self.settings.resolved_model_version,
            "detector": self.detector.describe(),
            "ppeClassifier": self.classifier.name,
            "ppeWeights": self.settings.ppe_weights or None,
            "mqtt": mqtt,
            "cameras": cameras,
            "events": self.events.count(),
            "scenarios": list(SCENARIOS),
        }

    def close(self) -> None:
        self.publisher.close()
