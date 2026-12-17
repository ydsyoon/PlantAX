import asyncio
import inspect
import json
import logging
import random
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

logger = logging.getLogger(__name__)

RecordHandler = Callable[[str | None, bytes | None], Awaitable[None] | None]


@dataclass
class ExponentialBackoff:
    initial_s: float = 1.0
    maximum_s: float = 30.0
    factor: float = 2.0
    jitter_ratio: float = 0.1
    attempts: int = 0

    def next_delay(self) -> float:
        base = min(self.maximum_s, self.initial_s * (self.factor ** self.attempts))
        self.attempts += 1
        return base * (1.0 + random.uniform(-self.jitter_ratio, self.jitter_ratio))

    def reset(self) -> None:
        self.attempts = 0


def _decode_key(raw_key: bytes | None) -> str | None:
    if raw_key is None:
        return None
    try:
        return raw_key.decode("utf-8")
    except UnicodeDecodeError:
        return None


@dataclass
class KafkaConsumerLoop:
    bootstrap_servers: str
    topics: tuple[str, ...]
    group_id: str
    handler: RecordHandler
    auto_offset_reset: str = "latest"
    backoff: ExponentialBackoff = field(default_factory=ExponentialBackoff)
    connected: bool = False
    records_consumed: int = 0
    last_error: str | None = None

    async def run(self, stop_event: asyncio.Event) -> None:
        while not stop_event.is_set():
            consumer = AIOKafkaConsumer(
                *self.topics,
                bootstrap_servers=self.bootstrap_servers,
                group_id=self.group_id,
                auto_offset_reset=self.auto_offset_reset,
                enable_auto_commit=True,
                request_timeout_ms=10000,
                retry_backoff_ms=500,
            )
            try:
                await consumer.start()
                self.connected = True
                self.last_error = None
                self.backoff.reset()
                logger.info("kafka consumer connected topics=%s group=%s", self.topics, self.group_id)
                while not stop_event.is_set():
                    batches = await consumer.getmany(timeout_ms=500, max_records=500)
                    for records in batches.values():
                        for record in records:
                            await self._dispatch(record.key, record.value)
            except asyncio.CancelledError:
                raise
            except Exception as error:
                self.last_error = f"{type(error).__name__}: {error}"
                logger.warning("kafka consumer unavailable: %s", self.last_error)
            finally:
                self.connected = False
                try:
                    await consumer.stop()
                except Exception:
                    pass
            if stop_event.is_set():
                break
            delay = self.backoff.next_delay()
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=delay)
            except TimeoutError:
                pass

    async def _dispatch(self, raw_key: bytes | None, raw_value: bytes | None) -> None:
        self.records_consumed += 1
        try:
            outcome = self.handler(_decode_key(raw_key), raw_value)
            if inspect.isawaitable(outcome):
                await outcome
        except Exception:
            logger.exception("kafka record handler failed")


@dataclass
class KafkaJsonProducer:
    bootstrap_servers: str
    enabled: bool = True
    send_timeout_s: float = 5.0
    backoff: ExponentialBackoff = field(default_factory=ExponentialBackoff)
    connected: bool = False
    sent: int = 0
    dropped: int = 0
    last_error: str | None = None
    _producer: AIOKafkaProducer | None = None
    _connect_task: asyncio.Task | None = None
    _stop_event: asyncio.Event = field(default_factory=asyncio.Event)

    async def start(self) -> None:
        if not self.enabled or self._connect_task is not None:
            return
        self._stop_event.clear()
        self._connect_task = asyncio.create_task(self._connect_loop())

    async def _connect_loop(self) -> None:
        while not self._stop_event.is_set() and self._producer is None:
            producer = AIOKafkaProducer(
                bootstrap_servers=self.bootstrap_servers,
                request_timeout_ms=10000,
                retry_backoff_ms=500,
                acks=1,
                value_serializer=lambda document: json.dumps(document, ensure_ascii=False).encode("utf-8"),
                key_serializer=lambda key: key.encode("utf-8") if key is not None else None,
            )
            try:
                await producer.start()
                self._producer = producer
                self.connected = True
                self.last_error = None
                self.backoff.reset()
                logger.info("kafka producer connected")
                return
            except asyncio.CancelledError:
                raise
            except Exception as error:
                self.last_error = f"{type(error).__name__}: {error}"
                logger.warning("kafka producer unavailable: %s", self.last_error)
                try:
                    await producer.stop()
                except Exception:
                    pass
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=self.backoff.next_delay())
            except TimeoutError:
                pass

    async def send_json(self, topic: str, key: str | None, document: dict[str, Any]) -> bool:
        if not self.enabled or self._producer is None:
            self.dropped += 1
            return False
        try:
            await asyncio.wait_for(self._producer.send_and_wait(topic, document, key=key), timeout=self.send_timeout_s)
            self.sent += 1
            return True
        except asyncio.CancelledError:
            raise
        except Exception as error:
            self.dropped += 1
            self.last_error = f"{type(error).__name__}: {error}"
            logger.warning("kafka send failed topic=%s: %s", topic, self.last_error)
            return False

    async def stop(self) -> None:
        self._stop_event.set()
        if self._connect_task is not None:
            self._connect_task.cancel()
            try:
                await self._connect_task
            except (asyncio.CancelledError, Exception):
                pass
            self._connect_task = None
        if self._producer is not None:
            try:
                await self._producer.stop()
            except Exception:
                pass
            self._producer = None
        self.connected = False

    def status(self) -> dict[str, Any]:
        return {"enabled": self.enabled, "connected": self.connected, "sent": self.sent, "dropped": self.dropped, "lastError": self.last_error}


def consumer_status(loop: KafkaConsumerLoop | None, enabled: bool) -> dict[str, Any]:
    if loop is None:
        return {"enabled": enabled, "connected": False, "consumed": 0, "lastError": None}
    return {"enabled": enabled, "connected": loop.connected, "consumed": loop.records_consumed, "lastError": loop.last_error}
