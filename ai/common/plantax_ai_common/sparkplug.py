import json
import math
import threading
import time
from dataclasses import dataclass, field
from typing import Any

NODE_MESSAGE_TYPES = frozenset({"NBIRTH", "NDEATH", "NDATA", "NCMD", "STATE"})
DEVICE_MESSAGE_TYPES = frozenset({"DBIRTH", "DDATA"})
IGNORED_METRIC_NAMES = frozenset({"bdSeq"})
QUALITY_GOOD = "GOOD"
QUALITY_BAD = "BAD"


@dataclass(frozen=True)
class SparkplugMetric:
    name: str
    value: float
    timestamp: int
    quality: str
    historical: bool


@dataclass(frozen=True)
class SparkplugMessage:
    message_type: str
    timestamp: int
    seq: int | None
    sim_clock_h: float | None
    metrics: tuple[SparkplugMetric, ...]
    historical: bool
    device: str | None = None

    @property
    def is_device_data(self) -> bool:
        return self.message_type in DEVICE_MESSAGE_TYPES


def message_type_from_topic(topic: str | None) -> str | None:
    if not topic:
        return None
    parts = topic.split("/")
    if len(parts) >= 3 and parts[0].startswith("spBv1.0"):
        return parts[2].upper()
    if len(parts) >= 2 and parts[0].startswith("spBv1.0"):
        return parts[1].upper()
    return None


def _coerce_number(value: Any) -> float | None:
    if isinstance(value, bool):
        return 1.0 if value else 0.0
    if isinstance(value, (int, float)):
        number = float(value)
        return number if math.isfinite(number) else None
    if isinstance(value, str):
        try:
            number = float(value)
        except ValueError:
            return None
        return number if math.isfinite(number) else None
    return None


def _decode(payload: bytes | bytearray | str | dict | None) -> dict | None:
    if payload is None:
        return None
    if isinstance(payload, dict):
        return payload
    try:
        text = payload.decode("utf-8") if isinstance(payload, (bytes, bytearray)) else payload
        decoded = json.loads(text)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
    return decoded if isinstance(decoded, dict) else None


def _infer_message_type(document: dict, metric_names: list[str]) -> str:
    if metric_names and all(name in IGNORED_METRIC_NAMES or name.startswith("Node Control/") for name in metric_names):
        return "NBIRTH"
    if document.get("device"):
        return "DDATA"
    return "DDATA" if metric_names else "UNKNOWN"


def parse_sparkplug(payload: bytes | bytearray | str | dict | None, topic: str | None = None) -> SparkplugMessage | None:
    document = _decode(payload)
    if document is None:
        return None
    raw_metrics = document.get("metrics")
    if not isinstance(raw_metrics, list):
        return None
    message_timestamp = _coerce_number(document.get("timestamp"))
    message_ts = int(message_timestamp) if message_timestamp is not None else int(time.time() * 1000)
    message_historical = bool(document.get("historical", False))
    names = [str(item.get("name")) for item in raw_metrics if isinstance(item, dict) and item.get("name") is not None]
    message_type = message_type_from_topic(topic) or _infer_message_type(document, names)
    metrics: list[SparkplugMetric] = []
    for item in raw_metrics:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        if not name or name in IGNORED_METRIC_NAMES or str(name).startswith("Node Control/"):
            continue
        value = _coerce_number(item.get("value"))
        if value is None:
            continue
        metric_timestamp = _coerce_number(item.get("timestamp"))
        metrics.append(
            SparkplugMetric(
                name=str(name),
                value=value,
                timestamp=int(metric_timestamp) if metric_timestamp is not None else message_ts,
                quality=str(item.get("quality", QUALITY_GOOD)).upper(),
                historical=message_historical or bool(item.get("historical", False)),
            )
        )
    seq_number = _coerce_number(document.get("seq"))
    sim_clock = _coerce_number(document.get("simClockH"))
    return SparkplugMessage(
        message_type=message_type,
        timestamp=message_ts,
        seq=int(seq_number) if seq_number is not None else None,
        sim_clock_h=sim_clock,
        metrics=tuple(metrics),
        historical=message_historical or (bool(metrics) and all(metric.historical for metric in metrics)),
        device=document.get("device"),
    )


@dataclass
class CachedValue:
    value: float
    timestamp: int
    quality: str


@dataclass
class TagCache:
    values_by_tag: dict[str, CachedValue] = field(default_factory=dict)
    sim_clock_h: float | None = None
    timestamp: int | None = None
    last_update_monotonic: float | None = None
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def apply(self, message: SparkplugMessage | None) -> list[str]:
        if message is None or not message.is_device_data:
            return []
        updated: list[str] = []
        with self._lock:
            for metric in message.metrics:
                if metric.quality == QUALITY_BAD:
                    continue
                current = self.values_by_tag.get(metric.name)
                if current is not None and metric.timestamp < current.timestamp:
                    continue
                self.values_by_tag[metric.name] = CachedValue(metric.value, metric.timestamp, metric.quality)
                updated.append(metric.name)
            if self.timestamp is None or message.timestamp >= self.timestamp:
                self.timestamp = message.timestamp
                if message.sim_clock_h is not None:
                    self.sim_clock_h = message.sim_clock_h
            if updated and not message.historical:
                self.last_update_monotonic = time.monotonic()
        return updated

    def apply_snapshot(self, snapshot: dict) -> list[str]:
        values = snapshot.get("values") if isinstance(snapshot, dict) else None
        if not isinstance(values, dict):
            return []
        timestamp = _coerce_number(snapshot.get("ts"))
        ts = int(timestamp) if timestamp is not None else int(time.time() * 1000)
        metrics = tuple(
            SparkplugMetric(str(name), number, ts, QUALITY_GOOD, False)
            for name, raw in values.items()
            if (number := _coerce_number(raw)) is not None
        )
        message = SparkplugMessage("DDATA", ts, None, _coerce_number(snapshot.get("simClockH")), metrics, False)
        return self.apply(message)

    def values(self) -> dict[str, float]:
        with self._lock:
            return {name: cached.value for name, cached in self.values_by_tag.items()}

    def get(self, tag: str) -> float | None:
        with self._lock:
            cached = self.values_by_tag.get(tag)
            return cached.value if cached is not None else None

    def has_all(self, tags: tuple[str, ...] | list[str]) -> bool:
        with self._lock:
            return all(tag in self.values_by_tag for tag in tags)

    def seconds_since_update(self) -> float | None:
        if self.last_update_monotonic is None:
            return None
        return time.monotonic() - self.last_update_monotonic
