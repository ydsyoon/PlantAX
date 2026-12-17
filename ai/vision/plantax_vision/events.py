import re
import threading
from collections import deque
from pathlib import Path

import cv2
import numpy as np

EVENT_ID_PATTERN = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class EventStore:
    def __init__(self, snapshot_dir: str | Path, max_events: int = 500) -> None:
        self.snapshot_dir = Path(snapshot_dir)
        self.snapshot_dir.mkdir(parents=True, exist_ok=True)
        self.max_events = max_events
        self._events: deque[dict] = deque(maxlen=max_events)
        self._lock = threading.Lock()

    def snapshot_path(self, event_id: str) -> Path | None:
        if not EVENT_ID_PATTERN.match(event_id):
            return None
        return self.snapshot_dir / f"{event_id}.jpg"

    def save_snapshot(self, event_id: str, image: np.ndarray) -> Path:
        path = self.snapshot_path(event_id)
        if path is None:
            raise ValueError("invalid event id")
        if not cv2.imwrite(str(path), image, [cv2.IMWRITE_JPEG_QUALITY, 85]):
            raise OSError(f"could not write snapshot {path}")
        return path

    def add(self, event: dict) -> None:
        with self._lock:
            if len(self._events) == self._events.maxlen:
                evicted = self._events[0]
                path = self.snapshot_path(evicted["eventId"])
                if path is not None:
                    path.unlink(missing_ok=True)
            self._events.append(event)

    def recent(self, limit: int = 50) -> list[dict]:
        with self._lock:
            items = list(self._events)
        return list(reversed(items))[:limit]

    def count(self) -> int:
        with self._lock:
            return len(self._events)

    def per_camera(self) -> dict[str, dict]:
        summary: dict[str, dict] = {}
        with self._lock:
            items = list(self._events)
        for event in items:
            entry = summary.setdefault(event["cameraId"], {"events": 0, "lastEventTs": None})
            entry["events"] += 1
            entry["lastEventTs"] = max(entry["lastEventTs"] or 0, event["ts"])
        return summary
