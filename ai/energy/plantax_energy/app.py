import asyncio
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, Field

from plantax_ai_common.settings import Settings
from plantax_ai_common.web import ApiError, create_service_app
from plantax_energy.recommendation import HeaterState
from plantax_energy.service import EnergyService

PREFIX = "/api/ai/energy"


class OptimizeRequest(BaseModel):
    o2: float | None = Field(default=None, ge=0.5, le=10.0)
    fuelTph: float | None = Field(default=None, gt=0.0)
    flueTemp: float | None = Field(default=None, gt=0.0)
    feedTph: float | None = Field(default=None, gt=0.0)


class TrainRequest(BaseModel):
    promote: bool = True
    seed: int | None = None


class PromoteRequest(BaseModel):
    version: int | None = None


def create_app(settings: Settings | None = None, service: EnergyService | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    service = service or EnergyService(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        bootstrap = asyncio.create_task(asyncio.to_thread(service.ensure_model)) if service.model is None else None
        try:
            yield
        finally:
            if bootstrap is not None and not bootstrap.done():
                bootstrap.cancel()

    app = create_service_app("PlantAX ai-energy", "1.0.0", lifespan)
    app.state.service = service

    @app.get(f"{PREFIX}/recommendation")
    async def recommendation() -> dict[str, Any]:
        return await asyncio.to_thread(service.recommend)

    @app.post(f"{PREFIX}/optimize")
    async def optimize(request: OptimizeRequest) -> dict[str, Any]:
        state = HeaterState(
            o2=request.o2 if request.o2 is not None else 4.0,
            fuel_tph=request.fuelTph,
            flue_temp=request.flueTemp,
            feed_tph=request.feedTph,
        )
        return await asyncio.to_thread(service.recommend, state, "what-if")

    @app.get(f"{PREFIX}/status")
    async def status() -> dict[str, Any]:
        return service.status()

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
        return {"model": "heater-eff", "modelVersion": model.version, **service.reference}

    return app
