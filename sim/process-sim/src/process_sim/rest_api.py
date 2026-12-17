from fastapi import FastAPI, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST
from pydantic import BaseModel
from starlette.exceptions import HTTPException as StarletteHTTPException

from process_sim import physics
from process_sim.errors import SimulationError
from process_sim.metrics import SimulationMetrics
from process_sim.runtime import SimulationRuntime
from process_sim.tags import ALL_TAGS


class TimeScaleRequest(BaseModel):
    scale: float


class PumpDegradationRequest(BaseModel):
    durationSimHours: float = physics.PUMP_DEFAULT_DEGRADATION_HOURS


class ActiveToggleRequest(BaseModel):
    active: bool = True


class GasLeakRequest(BaseModel):
    detectorId: str
    gas: str
    peak: float
    durationSimMin: float = 60.0


HTTP_STATUS_CODES = {
    400: "BAD_REQUEST",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    500: "INTERNAL_ERROR",
}


def create_app(runtime: SimulationRuntime, metrics: SimulationMetrics) -> FastAPI:
    engine = runtime.engine
    app = FastAPI(title="PlantAX process-sim", version="1.0.0")

    @app.exception_handler(SimulationError)
    async def handle_simulation_error(_: Request, error: SimulationError) -> JSONResponse:
        return JSONResponse(status_code=error.status_code, content=error.to_body())

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, error: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "code": "VALIDATION_ERROR",
                "message": "request validation failed",
                "details": {"errors": jsonable_encoder(error.errors())},
            },
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_error(_: Request, error: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=error.status_code,
            content={
                "code": HTTP_STATUS_CODES.get(error.status_code, "HTTP_ERROR"),
                "message": str(error.detail),
                "details": {},
            },
        )

    @app.get("/health")
    async def health() -> dict:
        return {"status": "UP"}

    @app.get("/metrics")
    async def prometheus_metrics() -> Response:
        metrics.grpc_streams.set(runtime.subscriber_count)
        return Response(content=metrics.render(), media_type=CONTENT_TYPE_LATEST)

    @app.get("/api/sim/tags")
    async def list_tags() -> list[dict]:
        return [tag.to_rest() for tag in ALL_TAGS]

    @app.get("/api/sim/snapshot")
    async def snapshot() -> dict:
        return engine.latest_snapshot.to_rest()

    @app.get("/api/sim/state")
    async def state() -> dict:
        return engine.state()

    @app.post("/api/sim/time-scale")
    async def set_time_scale(payload: TimeScaleRequest) -> dict:
        return engine.set_time_scale(payload.scale)

    @app.post("/api/sim/setpoints")
    async def set_setpoints(payload: dict[str, float]) -> dict:
        return engine.apply_setpoints(payload)

    @app.post("/api/sim/scenarios/pump-degradation")
    async def pump_degradation(payload: PumpDegradationRequest | None = None) -> dict:
        request = payload or PumpDegradationRequest()
        return engine.start_pump_degradation(request.durationSimHours)

    @app.post("/api/sim/scenarios/pump-repair")
    async def pump_repair() -> dict:
        return engine.repair_pump()

    @app.post("/api/sim/scenarios/bypass")
    async def bypass(payload: ActiveToggleRequest | None = None) -> dict:
        return engine.set_bypass((payload or ActiveToggleRequest()).active)

    @app.post("/api/sim/scenarios/gas-leak")
    async def gas_leak(payload: GasLeakRequest) -> dict:
        return engine.start_gas_leak(payload.detectorId, payload.gas, payload.peak, payload.durationSimMin)

    @app.post("/api/sim/scenarios/meter-fault")
    async def meter_fault(payload: ActiveToggleRequest | None = None) -> dict:
        return engine.set_meter_fault((payload or ActiveToggleRequest()).active)

    @app.post("/api/sim/reset")
    async def reset() -> dict:
        return engine.reset()

    @app.get("/api/sim/lab/latest")
    async def latest_lab_sample() -> dict:
        return engine.latest_lab_sample().to_rest()

    @app.get("/api/sim/lab")
    async def lab_samples(limit: int = Query(20, ge=1, le=1000)) -> list[dict]:
        return [sample.to_rest() for sample in engine.lab_samples(limit)]

    return app
