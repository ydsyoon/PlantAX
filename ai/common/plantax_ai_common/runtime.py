import asyncio
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from plantax_ai_common.http_sources import SimSnapshotFallback
from plantax_ai_common.kafka_io import KafkaConsumerLoop, KafkaJsonProducer, consumer_status
from plantax_ai_common.settings import Settings
from plantax_ai_common.sparkplug import TagCache

logger = logging.getLogger(__name__)

TAG_RAW_TOPIC = "plant.tag.raw"


class StreamingRuntime:
    def __init__(
        self,
        settings: Settings,
        group_id: str,
        cache: TagCache,
        record_handler: Callable[[str | None, bytes | None], Awaitable[None]],
        snapshot_handler: Callable[[dict], Awaitable[None]] | None = None,
        with_producer: bool = True,
        topics: tuple[str, ...] = (TAG_RAW_TOPIC,),
        fallback_interval_s: float = 1.0,
    ) -> None:
        self.settings = settings
        self.stop_event = asyncio.Event()
        self.tasks: list[asyncio.Task] = []
        self.producer = KafkaJsonProducer(settings.kafka_bootstrap, enabled=settings.kafka_enabled) if with_producer else None
        self.fallback = (
            SimSnapshotFallback(cache, settings.sim_url, snapshot_handler, interval_s=fallback_interval_s)
            if settings.sim_fallback_enabled and snapshot_handler is not None
            else None
        )
        self._record_handler = record_handler
        self.consumer = (
            KafkaConsumerLoop(settings.kafka_bootstrap, topics, group_id, self._on_record) if settings.kafka_enabled else None
        )

    async def _on_record(self, key: str | None, value: bytes | None) -> None:
        if self.fallback is not None and self.fallback.active:
            self.fallback.kafka_resumed()
        await self._record_handler(key, value)

    async def start(self) -> None:
        if self.producer is not None:
            await self.producer.start()
        if self.consumer is not None:
            self.tasks.append(asyncio.create_task(self.consumer.run(self.stop_event)))
        if self.fallback is not None:
            self.tasks.append(asyncio.create_task(self.fallback.run(self.stop_event)))

    def add_task(self, coroutine_factory: Callable[[asyncio.Event], Awaitable[None]]) -> None:
        self.tasks.append(asyncio.create_task(coroutine_factory(self.stop_event)))

    async def stop(self) -> None:
        self.stop_event.set()
        for task in self.tasks:
            task.cancel()
        for task in self.tasks:
            try:
                await task
            except (asyncio.CancelledError, Exception):
                pass
        self.tasks.clear()
        if self.producer is not None:
            await self.producer.stop()

    def status(self) -> dict[str, Any]:
        return {
            "consumer": consumer_status(self.consumer, self.settings.kafka_enabled),
            "producer": self.producer.status() if self.producer is not None else {"enabled": False},
            "simFallback": {"enabled": self.fallback is not None, "active": bool(self.fallback and self.fallback.active), "polls": self.fallback.polls if self.fallback else 0},
        }
