from dataclasses import dataclass

import cv2
import numpy as np

FRAME_WIDTH = 640
FRAME_HEIGHT = 480


@dataclass(frozen=True)
class Camera:
    camera_id: str
    zone: str
    equipment: str
    restricted_zone: tuple[tuple[int, int], ...]

    def restricted_polygon(self, width: int, height: int) -> np.ndarray:
        scale_x = width / FRAME_WIDTH
        scale_y = height / FRAME_HEIGHT
        points = [(int(x * scale_x), int(y * scale_y)) for x, y in self.restricted_zone]
        return np.array(points, dtype=np.int32)

    def contains_foot_point(self, bbox: list[int], width: int, height: int) -> bool:
        x, y, w, h = bbox
        foot = (float(x + w / 2), float(y + h - 2))
        return cv2.pointPolygonTest(self.restricted_polygon(width, height), foot, False) >= 0


CAMERAS: dict[str, Camera] = {
    "CAM-01": Camera("CAM-01", "P-101 정비구역", "P-101", ((380, 330), (600, 330), (630, 470), (360, 470))),
    "CAM-02": Camera("CAM-02", "H-101 가열로 전면", "H-101", ((20, 340), (230, 340), (240, 470), (10, 470))),
    "CAM-03": Camera("CAM-03", "C-101 맨홀 구역", "C-101", ((400, 320), (620, 320), (630, 470), (390, 470))),
}

DEFAULT_CAMERA_ID = "CAM-01"


def camera_for(camera_id: str, zone: str | None = None) -> Camera:
    camera = CAMERAS.get(camera_id)
    if camera is None:
        base = CAMERAS[DEFAULT_CAMERA_ID]
        return Camera(camera_id, zone or camera_id, base.equipment, base.restricted_zone)
    if zone and zone != camera.zone:
        return Camera(camera.camera_id, zone, camera.equipment, camera.restricted_zone)
    return camera
