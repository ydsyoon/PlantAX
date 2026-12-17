from dataclasses import replace

import pytest
from fastapi.testclient import TestClient

from plantax_vision.api import create_app
from plantax_vision.detector import DetectorUnavailable, PersonDetection
from plantax_vision.events import EventStore
from plantax_vision.ppe import HsvHeuristicClassifier
from plantax_vision.service import VisionService
from plantax_vision.settings import Settings


class FakeDetector:
    name = "fake-yolo"

    def __init__(self, boxes: list[list[int]] | None = None, fail: bool = False) -> None:
        self.boxes = boxes or []
        self.fail = fail
        self.calls = 0

    @property
    def available(self) -> bool:
        return not self.fail

    def detect(self, image):
        self.calls += 1
        if self.fail:
            raise DetectorUnavailable("weights missing")
        return [PersonDetection(list(box), 0.9, self.name) for box in self.boxes]

    def describe(self) -> dict:
        return {"name": self.name, "loaded": not self.fail}


class FakePublisher:
    def __init__(self, connected: bool = True) -> None:
        self.connected = connected
        self.messages: list[tuple[str, dict]] = []

    def publish(self, camera_id: str, payload: dict) -> bool:
        if not self.connected:
            return False
        self.messages.append((f"plantax/vision/ppe/{camera_id}", payload))
        return True

    def describe(self) -> dict:
        return {"enabled": True, "connected": self.connected}

    def close(self) -> None:
        return None


@pytest.fixture
def vision_settings(tmp_path) -> Settings:
    return replace(Settings(), mqtt_enabled=False, detector_enabled=False, snapshot_dir=str(tmp_path / "snapshots"))


@pytest.fixture
def make_service(vision_settings):
    def factory(detector=None, publisher=None, max_events: int = 500) -> VisionService:
        return VisionService(
            vision_settings,
            detector or FakeDetector(),
            HsvHeuristicClassifier(vision_settings.helmet_ratio, vision_settings.vest_ratio),
            publisher or FakePublisher(),
            EventStore(vision_settings.snapshot_dir, max_events),
        )

    return factory


@pytest.fixture
def publisher() -> FakePublisher:
    return FakePublisher()


@pytest.fixture
def client(make_service, vision_settings, publisher):
    service = make_service(publisher=publisher)
    app = create_app(service_factory=lambda: service, settings=vision_settings)
    with TestClient(app) as test_client:
        test_client.service = service
        yield test_client
