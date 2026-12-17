import argparse
import json
import zlib
from dataclasses import asdict, dataclass
from pathlib import Path

import cv2
import numpy as np

from .cameras import CAMERAS, FRAME_HEIGHT, FRAME_WIDTH, Camera, camera_for

SCENARIOS = ("COMPLIANT", "NO_HELMET", "NO_VEST", "RESTRICTED_ZONE")

HELMET_WHITE = (235, 235, 235)
HELMET_YELLOW = (0, 210, 255)
VEST_LIME = (0, 255, 200)
VEST_ORANGE = (0, 120, 255)
COVERALL_NAVY = (90, 50, 30)
COVERALL_GREY = (110, 95, 80)
SKIN = (140, 170, 210)
HAIR = (25, 30, 40)
BOOTS = (20, 20, 20)


@dataclass(frozen=True)
class WorkerSpec:
    center_x: int
    foot_y: int
    height: int
    helmet: tuple[int, int, int] | None
    vest: tuple[int, int, int] | None
    coverall: tuple[int, int, int] = COVERALL_NAVY


@dataclass(frozen=True)
class PersonTruth:
    bbox: list[int]
    helmet: bool
    vest: bool
    in_restricted_zone: bool


@dataclass(frozen=True)
class FrameMetadata:
    camera_id: str
    zone: str
    scenario: str
    width: int
    height: int
    seed: int
    persons: list[PersonTruth]
    restricted_zone: list[list[int]]

    def as_dict(self) -> dict:
        data = asdict(self)
        return {
            "cameraId": data["camera_id"],
            "zone": data["zone"],
            "scenario": data["scenario"],
            "width": data["width"],
            "height": data["height"],
            "seed": data["seed"],
            "restrictedZone": data["restricted_zone"],
            "persons": [
                {
                    "bbox": person["bbox"],
                    "helmet": person["helmet"],
                    "vest": person["vest"],
                    "inRestrictedZone": person["in_restricted_zone"],
                }
                for person in data["persons"]
            ],
        }


WORKER_LAYOUTS = {
    "CAM-01": {"left": (170, 440, 220), "middle": (300, 420, 200), "restricted": (500, 440, 210)},
    "CAM-02": {"left": (340, 440, 220), "middle": (470, 425, 200), "restricted": (125, 445, 210)},
    "CAM-03": {"left": (150, 440, 220), "middle": (280, 425, 200), "restricted": (510, 445, 210)},
}


def scenario_seed(camera_id: str, scenario: str) -> int:
    return zlib.crc32(f"{camera_id}:{scenario}".encode("utf-8"))


def _background(rng: np.random.Generator) -> np.ndarray:
    image = np.zeros((FRAME_HEIGHT, FRAME_WIDTH, 3), dtype=np.uint8)
    for row in range(FRAME_HEIGHT):
        if row < 300:
            shade = 120 + int(30 * row / 300)
            image[row, :] = (shade + 8, shade + 2, shade - 6)
        else:
            shade = 95 + int(20 * (row - 300) / 180)
            image[row, :] = (shade, shade, shade + 4)
    speckle = rng.normal(0, 3, (FRAME_HEIGHT - 300, FRAME_WIDTH, 1)).astype(np.int16)
    floor = image[300:].astype(np.int16) + speckle
    image[300:] = np.clip(floor, 0, 255).astype(np.uint8)
    cv2.line(image, (0, 300), (FRAME_WIDTH, 300), (70, 70, 70), 2)
    return image


def _pipe_rack(image: np.ndarray) -> None:
    for y, thickness, color in ((40, 14, (150, 150, 155)), (70, 10, (60, 110, 140)), (100, 12, (140, 140, 145))):
        cv2.line(image, (0, y), (FRAME_WIDTH, y), color, thickness)
        cv2.line(image, (0, y - thickness // 2), (FRAME_WIDTH, y - thickness // 2), (175, 175, 175), 1)
    for x in (30, 610):
        cv2.rectangle(image, (x - 6, 20), (x + 6, 300), (80, 80, 85), -1)
    cv2.rectangle(image, (0, 18), (FRAME_WIDTH, 26), (80, 80, 85), -1)


def _equipment(image: np.ndarray, camera: Camera) -> None:
    if camera.equipment == "P-101":
        cv2.rectangle(image, (420, 360), (610, 395), (60, 60, 60), -1)
        cv2.rectangle(image, (520, 300), (600, 360), (110, 95, 85), -1)
        cv2.circle(image, (465, 330), 32, (50, 90, 40), -1)
        cv2.circle(image, (465, 330), 12, (40, 60, 30), -1)
        cv2.rectangle(image, (495, 322), (522, 338), (70, 70, 70), -1)
        cv2.line(image, (465, 298), (465, 160), (50, 90, 40), 12)
        cv2.putText(image, "P-101", (440, 290), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (230, 230, 230), 1)
    elif camera.equipment == "H-101":
        cv2.rectangle(image, (20, 120), (250, 340), (40, 55, 110), -1)
        for row in range(140, 330, 22):
            cv2.line(image, (20, row), (250, row), (35, 45, 90), 2)
        for x in (70, 135, 200):
            cv2.circle(image, (x, 320), 9, (20, 30, 60), -1)
        cv2.putText(image, "H-101", (100, 112), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (230, 230, 230), 1)
    else:
        cv2.rectangle(image, (440, 0), (580, 330), (120, 118, 112), -1)
        cv2.ellipse(image, (510, 330), (70, 14), 0, 0, 180, (100, 98, 95), -1)
        cv2.circle(image, (510, 250), 26, (80, 80, 80), -1)
        cv2.circle(image, (510, 250), 20, (40, 40, 40), -1)
        cv2.putText(image, "C-101", (482, 205), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (230, 230, 230), 1)


def _restricted_marking(image: np.ndarray, polygon: np.ndarray) -> None:
    points = polygon.tolist()
    for index in range(len(points)):
        start = np.array(points[index], dtype=float)
        end = np.array(points[(index + 1) % len(points)], dtype=float)
        length = float(np.linalg.norm(end - start))
        segments = max(1, int(length // 14))
        for segment in range(segments):
            a = start + (end - start) * segment / segments
            b = start + (end - start) * (segment + 1) / segments
            color = (0, 215, 255) if segment % 2 == 0 else (25, 25, 25)
            cv2.line(image, tuple(int(v) for v in a), tuple(int(v) for v in b), color, 5)


def _draw_worker(image: np.ndarray, spec: WorkerSpec) -> list[int]:
    h = spec.height
    cx = spec.center_x
    top = spec.foot_y - h

    def y(fraction: float) -> int:
        return int(top + fraction * h)

    def dx(fraction: float) -> int:
        return int(fraction * h)

    cv2.rectangle(image, (cx - dx(0.10), y(0.52)), (cx - dx(0.015), y(0.96)), spec.coverall, -1)
    cv2.rectangle(image, (cx + dx(0.015), y(0.52)), (cx + dx(0.10), y(0.96)), spec.coverall, -1)
    cv2.rectangle(image, (cx - dx(0.115), y(0.95)), (cx - dx(0.01), y(1.0)), BOOTS, -1)
    cv2.rectangle(image, (cx + dx(0.01), y(0.95)), (cx + dx(0.115), y(1.0)), BOOTS, -1)
    cv2.rectangle(image, (cx - dx(0.11), y(0.18)), (cx + dx(0.11), y(0.53)), spec.coverall, -1)
    cv2.rectangle(image, (cx - dx(0.165), y(0.19)), (cx - dx(0.11), y(0.50)), spec.coverall, -1)
    cv2.rectangle(image, (cx + dx(0.11), y(0.19)), (cx + dx(0.165), y(0.50)), spec.coverall, -1)
    cv2.circle(image, (cx - dx(0.138), y(0.52)), dx(0.03), SKIN, -1)
    cv2.circle(image, (cx + dx(0.138), y(0.52)), dx(0.03), SKIN, -1)
    if spec.vest is not None:
        cv2.rectangle(image, (cx - dx(0.115), y(0.19)), (cx + dx(0.115), y(0.47)), spec.vest, -1)
        for stripe in (0.33, 0.42):
            cv2.rectangle(image, (cx - dx(0.115), y(stripe)), (cx + dx(0.115), y(stripe + 0.02)), (200, 200, 200), -1)
        cv2.line(image, (cx, y(0.19)), (cx, y(0.47)), (40, 40, 40), 1)
    cv2.rectangle(image, (cx - dx(0.025), y(0.15)), (cx + dx(0.025), y(0.19)), SKIN, -1)
    cv2.ellipse(image, (cx, y(0.095)), (dx(0.065), dx(0.08)), 0, 0, 360, SKIN, -1)
    cv2.circle(image, (cx - dx(0.025), y(0.09)), max(1, dx(0.008)), (40, 40, 40), -1)
    cv2.circle(image, (cx + dx(0.025), y(0.09)), max(1, dx(0.008)), (40, 40, 40), -1)
    if spec.helmet is not None:
        cv2.ellipse(image, (cx, y(0.075)), (dx(0.085), dx(0.07)), 0, 180, 360, spec.helmet, -1)
        cv2.rectangle(image, (cx - dx(0.1), y(0.068)), (cx + dx(0.1), y(0.083)), spec.helmet, -1)
    else:
        cv2.ellipse(image, (cx, y(0.06)), (dx(0.068), dx(0.05)), 0, 180, 360, HAIR, -1)
    return [cx - dx(0.17), top, dx(0.34), h]


def _workers_for(camera: Camera, scenario: str) -> list[WorkerSpec]:
    layout = WORKER_LAYOUTS.get(camera.camera_id, WORKER_LAYOUTS["CAM-01"])
    left = layout["left"]
    middle = layout["middle"]
    restricted = layout["restricted"]
    first = WorkerSpec(*left, helmet=HELMET_WHITE, vest=VEST_LIME)
    if scenario == "NO_HELMET":
        second = WorkerSpec(*middle, helmet=None, vest=VEST_ORANGE, coverall=COVERALL_GREY)
    elif scenario == "NO_VEST":
        second = WorkerSpec(*middle, helmet=HELMET_YELLOW, vest=None, coverall=COVERALL_GREY)
    elif scenario == "RESTRICTED_ZONE":
        second = WorkerSpec(*restricted, helmet=HELMET_YELLOW, vest=VEST_ORANGE, coverall=COVERALL_GREY)
    else:
        second = WorkerSpec(*middle, helmet=HELMET_YELLOW, vest=VEST_ORANGE, coverall=COVERALL_GREY)
    return [first, second]


def generate_frame(camera_id: str, scenario: str, zone: str | None = None) -> tuple[np.ndarray, FrameMetadata]:
    scenario = scenario.upper()
    if scenario not in SCENARIOS:
        raise ValueError(f"unknown scenario: {scenario}")
    camera = camera_for(camera_id, zone)
    seed = scenario_seed(camera.camera_id, scenario)
    rng = np.random.default_rng(seed)
    image = _background(rng)
    _pipe_rack(image)
    polygon = camera.restricted_polygon(FRAME_WIDTH, FRAME_HEIGHT)
    _restricted_marking(image, polygon)
    _equipment(image, camera)
    persons: list[PersonTruth] = []
    for spec in _workers_for(camera, scenario):
        bbox = _draw_worker(image, spec)
        persons.append(
            PersonTruth(
                bbox=bbox,
                helmet=spec.helmet is not None,
                vest=spec.vest is not None,
                in_restricted_zone=camera.contains_foot_point(bbox, FRAME_WIDTH, FRAME_HEIGHT),
            )
        )
    cv2.putText(image, f"{camera.camera_id}  2026-12-17 09:00:00", (12, 470), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (240, 240, 240), 1)
    noise = rng.normal(0, 4, image.shape).astype(np.int16)
    image = np.clip(image.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    image = cv2.GaussianBlur(image, (3, 3), 0)
    metadata = FrameMetadata(
        camera_id=camera.camera_id,
        zone=camera.zone,
        scenario=scenario,
        width=FRAME_WIDTH,
        height=FRAME_HEIGHT,
        seed=seed,
        persons=persons,
        restricted_zone=polygon.tolist(),
    )
    return image, metadata


def write_samples(output_dir: str | Path) -> list[Path]:
    root = Path(output_dir)
    root.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for camera_id in CAMERAS:
        for scenario in SCENARIOS:
            image, metadata = generate_frame(camera_id, scenario)
            stem = f"{camera_id}_{scenario}"
            image_path = root / f"{stem}.jpg"
            cv2.imwrite(str(image_path), image, [cv2.IMWRITE_JPEG_QUALITY, 90])
            (root / f"{stem}.json").write_text(json.dumps(metadata.as_dict(), ensure_ascii=False, indent=2), encoding="utf-8")
            written.append(image_path)
    return written


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate deterministic synthetic CCTV frames with ground-truth metadata")
    parser.add_argument("--out", default="data/samples")
    args = parser.parse_args()
    for path in write_samples(args.out):
        print(path)


if __name__ == "__main__":
    main()
