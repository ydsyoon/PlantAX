import json

import cv2
import numpy as np
import pytest

from plantax_vision.cameras import CAMERAS
from plantax_vision.ppe import HsvHeuristicClassifier, head_region, helmet_pixel_ratio, torso_region, vest_pixel_ratio
from plantax_vision.synthetic import SCENARIOS, generate_frame, write_samples


def test_frames_are_deterministic():
    first, first_meta = generate_frame("CAM-01", "NO_HELMET")
    second, second_meta = generate_frame("CAM-01", "NO_HELMET")
    assert np.array_equal(first, second)
    assert first_meta == second_meta
    other, _ = generate_frame("CAM-01", "COMPLIANT")
    assert not np.array_equal(first, other)


@pytest.mark.parametrize("camera_id", list(CAMERAS))
@pytest.mark.parametrize("scenario", SCENARIOS)
def test_metadata_matches_scenario(camera_id, scenario):
    image, metadata = generate_frame(camera_id, scenario)
    assert image.shape == (480, 640, 3)
    assert len(metadata.persons) == 2
    for person in metadata.persons:
        x, y, w, h = person.bbox
        assert 0 <= x and 0 <= y and x + w <= 640 and y + h <= 480
    helmets = [person.helmet for person in metadata.persons]
    vests = [person.vest for person in metadata.persons]
    zones = [person.in_restricted_zone for person in metadata.persons]
    assert helmets == [True, scenario != "NO_HELMET"]
    assert vests == [True, scenario != "NO_VEST"]
    assert zones == [False, scenario == "RESTRICTED_ZONE"]


@pytest.mark.parametrize("camera_id", list(CAMERAS))
@pytest.mark.parametrize("scenario", SCENARIOS)
def test_hsv_heuristic_agrees_with_ground_truth(camera_id, scenario):
    image, metadata = generate_frame(camera_id, scenario)
    classifier = HsvHeuristicClassifier()
    for person, judgement in zip(metadata.persons, classifier.classify(image, [p.bbox for p in metadata.persons])):
        assert judgement.helmet.present == person.helmet
        assert judgement.vest.present == person.vest
        assert 0.5 <= judgement.helmet.confidence <= 0.97


def test_heuristic_on_plain_colour_patches():
    white = np.full((40, 40, 3), 235, dtype=np.uint8)
    dark = np.full((40, 40, 3), 30, dtype=np.uint8)
    lime = np.zeros((40, 40, 3), dtype=np.uint8)
    lime[:] = (0, 255, 200)
    navy = np.zeros((40, 40, 3), dtype=np.uint8)
    navy[:] = (90, 50, 30)
    region = [0, 0, 40, 40]
    assert helmet_pixel_ratio(white, region) == 1.0
    assert helmet_pixel_ratio(dark, region) == 0.0
    assert vest_pixel_ratio(lime, region) == 1.0
    assert vest_pixel_ratio(navy, region) == 0.0


def test_regions_are_clipped_to_image():
    assert head_region([600, -10, 100, 200], 640, 480)[0] + head_region([600, -10, 100, 200], 640, 480)[2] <= 640
    x, y, w, h = torso_region([-20, 400, 100, 200], 640, 480)
    assert x >= 0 and y + h <= 480 and w > 0 and h > 0


def test_write_samples_creates_images_and_metadata(tmp_path):
    written = write_samples(tmp_path)
    assert len(written) == len(CAMERAS) * len(SCENARIOS)
    metadata = json.loads((tmp_path / "CAM-01_NO_HELMET.json").read_text(encoding="utf-8"))
    assert metadata["cameraId"] == "CAM-01" and metadata["zone"] == "P-101 정비구역"
    assert cv2.imread(str(written[0])) is not None
