import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from plantax_ai_common.sparkplug import TagCache

logger = logging.getLogger(__name__)


def fetch_json(url: str, timeout_s: float = 3.0, params: dict[str, Any] | None = None) -> Any | None:
    try:
        response = httpx.get(url, timeout=timeout_s, params=params)
        if response.status_code != 200:
            return None
        return response.json()
    except (httpx.HTTPError, ValueError):
        return None


async def fetch_json_async(client: httpx.AsyncClient, url: str, params: dict[str, Any] | None = None) -> Any | None:
    try:
        response = await client.get(url, params=params)
        if response.status_code != 200:
            return None
        return response.json()
    except (httpx.HTTPError, ValueError):
        return None


def latest_plant_values(historian_url: str, sim_url: str, timeout_s: float = 3.0) -> tuple[dict[str, float], str, dict[str, Any]]:
    historian = fetch_json(f"{historian_url}/api/historian/tags/latest", timeout_s)
    if isinstance(historian, dict) and isinstance(historian.get("values"), dict) and historian["values"]:
        return _numeric(historian["values"]), "historian", historian
    snapshot = fetch_json(f"{sim_url}/api/sim/snapshot", timeout_s)
    if isinstance(snapshot, dict) and isinstance(snapshot.get("values"), dict) and snapshot["values"]:
        return _numeric(snapshot["values"]), "sim", snapshot
    return {}, "default", {}


def _numeric(values: dict[str, Any]) -> dict[str, float]:
    result: dict[str, float] = {}
    for name, raw in values.items():
        if isinstance(raw, (int, float)) and not isinstance(raw, bool):
            result[str(name)] = float(raw)
    return result


class SimSnapshotFallback:
    def __init__(
        self,
        cache: TagCache,
        sim_url: str,
        on_snapshot: Callable[[dict], Awaitable[None] | None] | None = None,
        interval_s: float = 1.0,
        stale_after_s: float = 10.0,
        timeout_s: float = 2.0,
    ) -> None:
        self.cache = cache
        self.sim_url = sim_url
        self.on_snapshot = on_snapshot
        self.interval_s = interval_s
        self.stale_after_s = stale_after_s
        self.timeout_s = timeout_s
        self.active = False
        self.polls = 0
        self._started = time.monotonic()

    def _is_stale(self) -> bool:
        age = self.cache.seconds_since_update()
        if age is None:
            return time.monotonic() - self._started >= self.stale_after_s
        return age >= self.stale_after_s

    async def run(self, stop_event: asyncio.Event) -> None:
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            while not stop_event.is_set():
                if self._is_stale() or self.active:
                    snapshot = await fetch_json_async(client, f"{self.sim_url}/api/sim/snapshot")
                    if isinstance(snapshot, dict) and isinstance(snapshot.get("values"), dict):
                        if not self.active:
                            logger.info("using process-sim snapshot fallback")
                        self.active = True
                        self.polls += 1
                        self.cache.apply_snapshot(snapshot)
                        if self.on_snapshot is not None:
                            outcome = self.on_snapshot(snapshot)
                            if asyncio.iscoroutine(outcome):
                                await outcome
                    else:
                        self.active = False
                try:
                    await asyncio.wait_for(stop_event.wait(), timeout=self.interval_s if self.active else max(self.interval_s, 5.0))
                except TimeoutError:
                    pass

    def kafka_resumed(self) -> None:
        self.active = False
