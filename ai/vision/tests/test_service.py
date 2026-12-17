import cv2

from plantax_vision.service import METADATA_SOURCE
from plantax_vision.synthetic import generate_frame

from .conftest import FakeDetector, FakePublisher

PAYLOAD_KEYS = {"eventId", "ts", "cameraId", "zone", "violation", "confidence", "bbox", "snapshotUrl", "modelVersion"}


def test_no_helmet_simulation_publishes_one_violation_with_spec_payload(make_service):
    publisher = FakePublisher()
    service = make_service(publisher=publisher)
    result = service.simulate("CAM-01", "P-101 정비구역", "NO_HELMET")
    assert result["personSource"] == METADATA_SOURCE
    assert [event["violation"] for event in result["violations"]] == ["NO_HELMET"]
    topic, payload = publisher.messages[0]
    assert topic == "plantax/vision/ppe/CAM-01"
    assert set(payload) == PAYLOAD_KEYS
    assert payload["zone"] == "P-101 정비구역"
    assert payload["snapshotUrl"] == f"/api/ai/vision/snapshots/{payload['eventId']}.jpg"
    assert payload["modelVersion"] == "ppe-yolo26n@1"
    assert len(payload["bbox"]) == 4 and all(isinstance(value, int) for value in payload["bbox"])
    assert 0.5 <= payload["confidence"] <= 1.0
    assert isinstance(payload["ts"], int)
    snapshot = service.events.snapshot_path(payload["eventId"])
    assert snapshot.is_file() and cv2.imread(str(snapshot)) is not None
    assert result["violations"][0]["published"] is True


def test_compliant_simulation_has_no_events(make_service):
    publisher = FakePublisher()
    service = make_service(publisher=publisher)
    result = service.simulate("CAM-02", None, "COMPLIANT")
    assert result["violations"] == []
    assert publisher.messages == []
    assert result["zone"] == "H-101 가열로 전면"


def test_vest_and_restricted_zone_scenarios(make_service):
    service = make_service()
    assert [e["violation"] for e in service.simulate("CAM-03", None, "NO_VEST")["violations"]] == ["NO_VEST"]
    assert [e["violation"] for e in service.simulate("CAM-03", None, "RESTRICTED_ZONE")["violations"]] == ["RESTRICTED_ZONE"]


def test_detector_boxes_are_used_and_metadata_fills_gaps(make_service):
    _, metadata = generate_frame("CAM-01", "NO_HELMET")
    detector = FakeDetector(boxes=[metadata.persons[1].bbox])
    service = make_service(detector=detector)
    result = service.simulate("CAM-01", None, "NO_HELMET")
    assert result["personSource"] == "mixed"
    assert result["personCounts"] == {"detector": 1, "metadata": 1}
    assert result["violations"][0]["confidence"] < 0.97


def test_broker_down_keeps_events_locally(make_service):
    service = make_service(publisher=FakePublisher(connected=False))
    result = service.simulate("CAM-01", None, "NO_HELMET")
    assert result["violations"][0]["published"] is False
    assert service.events.count() == 1


def test_detector_failure_falls_back_to_metadata_in_simulation(make_service):
    service = make_service(detector=FakeDetector(fail=True))
    result = service.simulate("CAM-01", None, "NO_HELMET")
    assert result["detectorError"] == "weights missing"
    assert len(result["violations"]) == 1


def test_event_store_evicts_old_snapshots(make_service):
    service = make_service(max_events=2)
    ids = [service.simulate("CAM-01", None, "NO_HELMET")["violations"][0]["eventId"] for _ in range(3)]
    assert service.events.count() == 2
    assert not service.events.snapshot_path(ids[0]).exists()
    assert service.events.snapshot_path(ids[2]).exists()
    assert service.events.recent(1)[0]["eventId"] == ids[2]
