import os
from dataclasses import dataclass


def _env(name: str, default: str) -> str:
    value = os.environ.get(name)
    return default if value is None or value == "" else value


def _env_bool(name: str, default: bool) -> bool:
    return _env(name, "true" if default else "false").lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class Settings:
    port: int = 8205
    mqtt_enabled: bool = True
    mqtt_host: str = "hivemq"
    mqtt_port: int = 1883
    mqtt_client_id: str = "ai-vision"
    detector_enabled: bool = True
    yolo_weights: str = "data/models/yolo26n.pt"
    yolo_device: str = "cpu"
    person_confidence: float = 0.35
    ppe_weights: str = ""
    model_version: str = ""
    snapshot_dir: str = "data/snapshots"
    max_events: int = 500
    helmet_ratio: float = 0.18
    vest_ratio: float = 0.15

    @property
    def resolved_model_version(self) -> str:
        if self.model_version:
            return self.model_version
        return "ppe-yolo26n-ft@1" if self.ppe_weights else "ppe-yolo26n@1"

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            port=int(_env("PORT", "8205")),
            mqtt_enabled=_env_bool("MQTT_ENABLED", True),
            mqtt_host=_env("MQTT_HOST", "hivemq"),
            mqtt_port=int(_env("MQTT_PORT", "1883")),
            mqtt_client_id=_env("MQTT_CLIENT_ID", "ai-vision"),
            detector_enabled=_env_bool("DETECTOR_ENABLED", True),
            yolo_weights=_env("YOLO_WEIGHTS", "data/models/yolo26n.pt"),
            yolo_device=_env("YOLO_DEVICE", "cpu"),
            person_confidence=float(_env("PERSON_CONFIDENCE", "0.35")),
            ppe_weights=_env("PPE_WEIGHTS", ""),
            model_version=_env("MODEL_VERSION", ""),
            snapshot_dir=_env("SNAPSHOT_DIR", "data/snapshots"),
            max_events=int(_env("MAX_EVENTS", "500")),
            helmet_ratio=float(_env("HELMET_RATIO", "0.18")),
            vest_ratio=float(_env("VEST_RATIO", "0.15")),
        )
