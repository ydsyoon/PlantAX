import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Query
from pydantic import BaseModel, Field

from plantax_ai_common.runtime import StreamingRuntime
from plantax_ai_common.settings import Settings
from plantax_ai_common.web import ApiError, create_service_app
from plantax_softsensor.service import SoftSensorService

PREFIX = "/api/ai/softsensor"


class PredictRequest(BaseModel):
    values: dict[str, float] = Field(default_factory=dict)


class TrainRequest(BaseModel):
    promote: bool = True
    seed: int | None = None


class PromoteRequest(BaseModel):
    version: int | None = None


def create_app(settings: Settings | None = None, service: SoftSensorService | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    service = service or SoftSensorService(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        runtime = StreamingRuntime(settings, "ai-softsensor", service.cache, service.handle_record, service.handle_snapshot, fallback_interval_s=5.0)
        service.producer = runtime.producer
        app.state.runtime = runtime
        bootstrap = asyncio.create_task(asyncio.to_thread(service.ensure_model)) if service.model is None else None
        await runtime.start()
        runtime.add_task(service.publish_loop)
        try:
            yield
        finally:
            await runtime.stop()
            if bootstrap is not None and not bootstrap.done():
                bootstrap.cancel()

    app = create_service_app("PlantAX ai-softsensor", "1.0.0", lifespan)
    app.state.service = service

    @app.get(f"{PREFIX}/latest")
    async def latest() -> dict[str, Any]:
        if service.latest is None:
            raise ApiError(404, "NO_DATA", "아직 추정값이 없습니다. 태그 데이터 수신을 기다리는 중입니다.")
        return service.latest

    @app.get(f"{PREFIX}/history")
    async def history(limit: int = Query(360, ge=1, le=2000)) -> list[dict[str, Any]]:
        return list(service.history)[-limit:]

    @app.post(f"{PREFIX}/predict")
    async def predict(request: PredictRequest) -> dict[str, Any]:
        if not request.values:
            raise ApiError(422, "MISSING_TAGS", "values가 비어 있습니다.")
        return await asyncio.to_thread(service.predict, request.values)

    @app.get(f"{PREFIX}/status")
    async def status() -> dict[str, Any]:
        document = service.status()
        runtime = getattr(app.state, "runtime", None)
        if runtime is not None:
            document["kafka"] = runtime.status()
        return document

    @app.post(f"{PREFIX}/train")
    async def train(request: TrainRequest | None = None) -> dict[str, Any]:
        request = request or TrainRequest()
        return await asyncio.to_thread(service.train, request.promote, request.seed)

    @app.post(f"{PREFIX}/promote")
    async def promote(request: PromoteRequest | None = None) -> dict[str, Any]:
        return await asyncio.to_thread(service.promote, request.version if request else None)

    @app.get(f"{PREFIX}/reference-profile")
    async def reference_profile() -> dict[str, Any]:
        model = service.require_model()
        if service.reference is None:
            raise ApiError(503, "MODEL_NOT_READY", "학습 기준 분포가 아직 없습니다.")
        return {"model": "softsensor-t95", "modelVersion": model.metadata.version, **service.reference}

    return app
