import cv2

from plantax_vision.synthetic import generate_frame

from .conftest import FakeDetector


def jpeg_bytes(camera_id: str, scenario: str) -> bytes:
    image, _ = generate_frame(camera_id, scenario)
    return cv2.imencode(".jpg", image)[1].tobytes()


def test_health_and_metrics(client):
    assert client.get("/health").json() == {"status": "UP"}
    client.post("/api/ai/vision/simulate", json={"cameraId": "CAM-01", "zone": "P-101 정비구역", "scenario": "NO_HELMET"})
    body = client.get("/metrics").text
    assert "plantax_vision_violations_total" in body
    assert "plantax_vision_frames_total" in body


def test_simulate_events_and_snapshot_roundtrip(client, publisher):
    response = client.post("/api/ai/vision/simulate", json={"cameraId": "CAM-01", "zone": "P-101 정비구역", "scenario": "NO_HELMET"})
    assert response.status_code == 200
    body = response.json()
    assert body["violations"][0]["violation"] == "NO_HELMET"
    assert {"detections", "violations", "personSource"} <= set(body)
    event_id = body["violations"][0]["eventId"]
    events = client.get("/api/ai/vision/events", params={"limit": 10}).json()
    assert events[0]["eventId"] == event_id
    snapshot = client.get(body["violations"][0]["snapshotUrl"])
    assert snapshot.status_code == 200
    assert snapshot.headers["content-type"] == "image/jpeg"
    assert snapshot.content[:2] == b"\xff\xd8"
    assert publisher.messages[0][0] == "plantax/vision/ppe/CAM-01"


def test_compliant_simulation_returns_no_violations(client):
    body = client.post("/api/ai/vision/simulate", json={"cameraId": "CAM-01", "scenario": "COMPLIANT"}).json()
    assert body["violations"] == []
    assert sum(1 for item in body["detections"] if item["cls"] == "person") == 2


def test_snapshot_not_found_and_path_traversal(client):
    assert client.get("/api/ai/vision/snapshots/00000000-0000-0000-0000-000000000000.jpg").json()["code"] == "SNAPSHOT_NOT_FOUND"
    assert client.get("/api/ai/vision/snapshots/..%2F..%2Fsecret.jpg").status_code == 404


def test_status_lists_cameras_and_components(client):
    client.post("/api/ai/vision/simulate", json={"cameraId": "CAM-01", "scenario": "NO_HELMET"})
    status = client.get("/api/ai/vision/status").json()
    assert status["model"] == "yolo26n"
    assert status["ppeClassifier"] == "hsv-heuristic"
    assert status["mqtt"]["connected"] is True
    cam01 = next(camera for camera in status["cameras"] if camera["cameraId"] == "CAM-01")
    assert cam01["events"] == 1 and cam01["lastEventTs"]


def test_detect_with_multipart_image(make_service, vision_settings):
    from fastapi.testclient import TestClient

    from plantax_vision.api import create_app

    _, metadata = generate_frame("CAM-01", "NO_VEST")
    service = make_service(detector=FakeDetector(boxes=[person.bbox for person in metadata.persons]))
    with TestClient(create_app(service_factory=lambda: service, settings=vision_settings)) as client:
        response = client.post(
            "/api/ai/vision/detect",
            files={"image": ("frame.jpg", jpeg_bytes("CAM-01", "NO_VEST"), "image/jpeg")},
        )
        assert response.status_code == 200
        body = response.json()
        classes = [item["cls"] for item in body["detections"]]
        assert classes.count("person") == 2
        assert "no_vest" in classes
        assert [violation["violation"] for violation in body["violations"]] == ["NO_VEST"]
        assert {"cls", "confidence", "bbox"} <= set(body["detections"][0])
        zone = client.post(
            "/api/ai/vision/detect",
            files={"image": ("frame.jpg", jpeg_bytes("CAM-01", "NO_VEST"), "image/jpeg")},
            data={"cameraId": "CAM-01"},
        ).json()
        assert [violation["violation"] for violation in zone["violations"]] == ["NO_VEST"]


def test_detect_errors(client, make_service, vision_settings):
    bad = client.post("/api/ai/vision/detect", files={"image": ("x.jpg", b"not an image", "image/jpeg")})
    assert bad.status_code == 400 and bad.json()["code"] == "INVALID_IMAGE"
    missing = client.post("/api/ai/vision/detect")
    assert missing.status_code == 422 and missing.json()["code"] == "VALIDATION_ERROR"

    from fastapi.testclient import TestClient

    from plantax_vision.api import create_app

    service = make_service(detector=FakeDetector(fail=True))
    with TestClient(create_app(service_factory=lambda: service, settings=vision_settings)) as failing:
        response = failing.post("/api/ai/vision/detect", files={"image": ("f.jpg", jpeg_bytes("CAM-01", "COMPLIANT"), "image/jpeg")})
        assert response.status_code == 503
        assert response.json()["code"] == "DETECTOR_UNAVAILABLE"


def test_simulate_validation_and_sample_frames(client):
    invalid = client.post("/api/ai/vision/simulate", json={"cameraId": "CAM-01", "scenario": "DANCING"})
    assert invalid.status_code == 422
    sample = client.get("/api/ai/vision/samples/CAM-02/no_helmet.jpg")
    assert sample.status_code == 200 and sample.content[:2] == b"\xff\xd8"
