import os
from dataclasses import dataclass, field
from pathlib import Path


def _env_text(name: str, default: str) -> str:
    value = os.environ.get(name)
    if value is None or value.strip() == "":
        return default
    return value.strip()


def _env_bool(name: str, default: bool) -> bool:
    value = os.environ.get(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _env_float(name: str, default: float) -> float:
    value = os.environ.get(name)
    if value is None or value.strip() == "":
        return default
    return float(value)


@dataclass(frozen=True)
class Settings:
    kafka_bootstrap: str = "kafka:9092"
    kafka_enabled: bool = True
    sim_url: str = "http://process-sim:8100"
    historian_url: str = "http://historian-svc:8084"
    mlflow_tracking_uri: str = "http://mlflow:5000"
    mlflow_local_dir: Path = field(default_factory=lambda: Path("./mlruns"))
    model_dir: Path = field(default_factory=lambda: Path("./models"))
    otel_endpoint: str = "http://otel-collector:4317"
    train_on_startup: bool = True
    sim_fallback_enabled: bool = True
    http_timeout_s: float = 3.0

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            kafka_bootstrap=_env_text("KAFKA_BOOTSTRAP", "kafka:9092"),
            kafka_enabled=_env_bool("PLANTAX_KAFKA_ENABLED", True),
            sim_url=_env_text("SIM_URL", "http://process-sim:8100").rstrip("/"),
            historian_url=_env_text("HISTORIAN_URL", "http://historian-svc:8084").rstrip("/"),
            mlflow_tracking_uri=_env_text("MLFLOW_TRACKING_URI", "http://mlflow:5000").rstrip("/"),
            mlflow_local_dir=Path(_env_text("PLANTAX_MLFLOW_LOCAL_DIR", "./mlruns")),
            model_dir=Path(_env_text("PLANTAX_MODEL_DIR", "./models")),
            otel_endpoint=_env_text("OTEL_EXPORTER_OTLP_ENDPOINT", "http://otel-collector:4317"),
            train_on_startup=_env_bool("PLANTAX_TRAIN_ON_STARTUP", True),
            sim_fallback_enabled=_env_bool("PLANTAX_SIM_FALLBACK", True),
            http_timeout_s=_env_float("PLANTAX_HTTP_TIMEOUT_S", 3.0),
        )
