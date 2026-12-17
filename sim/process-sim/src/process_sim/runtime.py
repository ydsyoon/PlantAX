import asyncio
import contextlib
import logging
import time
from collections.abc import Callable

from process_sim.engine import SimulationEngine, Snapshot

logger = logging.getLogger("process_sim.runtime")

SUBSCRIBER_QUEUE_SIZE = 32
TICK_PERIOD_SECONDS = 1.0

SnapshotListener = Callable[[Snapshot], None]


class SimulationRuntime:
    def __init__(self, engine: SimulationEngine) -> None:
        self.engine = engine
        self._listeners: list[SnapshotListener] = []
        self._subscribers: set[asyncio.Queue[Snapshot]] = set()

    def add_listener(self, listener: SnapshotListener) -> None:
        self._listeners.append(listener)
        listener(self.engine.latest_snapshot)

    def subscribe(self) -> asyncio.Queue[Snapshot]:
        queue: asyncio.Queue[Snapshot] = asyncio.Queue(maxsize=SUBSCRIBER_QUEUE_SIZE)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[Snapshot]) -> None:
        self._subscribers.discard(queue)

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    def publish_tick(self) -> Snapshot:
        snapshot = self.engine.tick()
        self.publish(snapshot)
        return snapshot

    def publish(self, snapshot: Snapshot) -> None:
        for listener in self._listeners:
            try:
                listener(snapshot)
            except Exception:
                logger.exception("snapshot listener failed")
        for queue in list(self._subscribers):
            if queue.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            queue.put_nowait(snapshot)

    async def run(self) -> None:
        next_deadline = time.monotonic() + TICK_PERIOD_SECONDS
        while True:
            await asyncio.sleep(max(0.0, next_deadline - time.monotonic()))
            self.publish_tick()
            next_deadline += TICK_PERIOD_SECONDS
            lag = time.monotonic() - next_deadline
            if lag > TICK_PERIOD_SECONDS:
                next_deadline = time.monotonic() + TICK_PERIOD_SECONDS
