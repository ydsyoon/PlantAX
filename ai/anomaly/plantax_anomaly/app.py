import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Query
from pydantic import BaseModel, Field

from plantax_ai_common.runtime import StreamingRuntime
from plantax_ai_common.settings import Settings
from plantax_ai_common.web import ApiError, create_service_app
from plantax_anomaly.model import EQUIPMENT_ID
from plantax_anomaly.service import AnomalyService

PREFIX = "/api/ai/anomaly"


class WindowPoint(BaseModel):
    ts: int | None = None
    simClockH: float | None = None
    values: dict[str, float] = Field(default_factory=dict)


class ScoreRequest(BaseModel):
    equipmentId: str = EQUIPMENT_ID
    window: list[WindowPoint]


class TrainRequest(BaseModel):
    promote: bool = True
    seed: int | None = None


class PromoteRequest(BaseModel):
    version: int | None = None


def create_app(settings: Settings | None = None, service: AnomalyService | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    service = service or AnomalyService(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = StreamingRuntime(settings, "ai-anomaly", service.cache, service.handle_record, service.handle_snapshot)
        service.producer = runtime.producer
        app.state.runtime = runtime
        bootstrap = asyncio.create_task(asyncio.to_thread(service.ensure_model)) if service.model is None else None
        await runtime.start()
        try:
            yield
        finally:
            await runtime.stop()
            if bootstrap is not None and not bootstrap.done():
                bootstrap.cancel()

    app = create_service_app("PlantAX ai-anomaly", "1.0.0", lifespan)
    app.state.service = service

    @app.get(f"{PREFIX}/status")
    async def status() -> dict[str, Any]:
        document = service.status()
        runtime = getattr(app.state, "runtime", None)
        if runtime is not None:
            document["kafka"] = runtime.status()
        return document

    @app.get(f"{PREFIX}/scores/latest")
    async def latest_scores() -> list[dict[str, Any]]:
        return service.latest_scores()

    @app.get(f"{PREFIX}/scores")
    async def scores(equipmentId: str = Query(EQUIPMENT_ID), limit: int = Query(300, ge=1, le=5000)) -> list[dict[str, Any]]:
        return service.score_history(equipmentId, limit)

    @app.post(f"{PREFIX}/score")
    async def score(request: ScoreRequest) -> dict[str, Any]:
        return service.score_window(request.equipmentId, [point.model_dump() for point in request.window])

    @app.post(f"{PREFIX}/train")
    async def train(request: TrainRequest | None = None) -> dict[str, Any]:
        request = request or TrainRequest()
        return await asyncio.to_thread(service.train, request.promote, request.seed)

    @app.post(f"{PREFIX}/promote")
    async def promote(request: PromoteRequest | None = None) -> dict[str, Any]:
        return await asyncio.to_thread(service.promote, request.version if request else None)

    @app.get(f"{PREFIX}/reference-profile")
    async def reference_profile() -> dict[str, Any]:
        if service.reference is None:
            raise ApiError(503, "MODEL_NOT_READY", "학습 기준 분포가 아직 없습니다.")
        model = service.require_model()
        return {"model": "pump-anomaly", "modelVersion": model.metadata.version, **service.reference}

    return app
