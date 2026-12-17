import os
from pathlib import Path

import numpy as np
import pytest

WEIGHTS = os.environ.get("YOLO_TEST_WEIGHTS", str(Path(__file__).resolve().parent.parent / "data" / "models" / "yolo26n.pt"))

pytestmark = [
    pytest.mark.yolo,
    pytest.mark.skipif(not Path(WEIGHTS).is_file(), reason="yolo26n.pt not present locally"),
]


def test_real_yolo26n_runs_on_synthetic_frame():
    from plantax_vision.detector import YoloPersonDetector
    from plantax_vision.synthetic import generate_frame

    detector = YoloPersonDetector(WEIGHTS)
    assert detector.available
    image, _ = generate_frame("CAM-01", "NO_HELMET")
    detections = detector.detect(image)
    assert isinstance(detections, list)
    assert detector.detect(np.zeros((320, 320, 3), dtype=np.uint8)) == []
    assert detector.describe()["loaded"] is True
