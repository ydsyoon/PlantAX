import asyncio
import json
import logging
from collections.abc import Callable
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, File, Form, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException

from .detector import DetectorUnavailable
from .service import InvalidImage, VisionService
from .settings import Settings
from .synthetic import SCENARIOS

log = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024


class SimulateRequest(BaseModel):
    cameraId: str = Field(default="CAM-01", min_length=1, max_length=40)
    zone: str | None = Field(default=None, max_length=100)
    scenario: Literal["NO_HELMET", "COMPLIANT", "NO_VEST", "RESTRICTED_ZONE"] = "NO_HELMET"


def error_body(code: str, message: str, details: dict | None = None) -> dict:
    return {"code": code, "message": message, "details": details or {}}


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details: dict | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.body = error_body(code, message, details)


def create_app(service_factory: Callable[[], VisionService] | None = None, settings: Settings | None = None) -> FastAPI:
    resolved_settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        factory = service_factory or (lambda: VisionService.from_settings(resolved_settings))
        service = await asyncio.to_thread(factory)
        app.state.service = service
        await asyncio.to_thread(service.warm_up)
        yield
        service.close()

    app = FastAPI(title="PlantAX ai-vision", version="1.0.0", lifespan=lifespan)

    def service_of(request: Request) -> VisionService:
        return request.app.state.service

    @app.exception_handler(ApiError)
    async def api_error(request: Request, error: ApiError):
        return JSONResponse(status_code=error.status, content=error.body)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError):
        details = {"errors": json.loads(json.dumps(error.errors(), default=str))}
        return JSONResponse(status_code=422, content=error_body("VALIDATION_ERROR", "요청 형식이 올바르지 않습니다.", details))

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException):
        codes = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}
        return JSONResponse(
            status_code=error.status_code,
            content=error_body(codes.get(error.status_code, "HTTP_ERROR"), str(error.detail)),
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, error: Exception):
        log.exception("unhandled error")
        return JSONResponse(status_code=500, content=error_body("INTERNAL_ERROR", str(error)))

    @app.get("/health")
    async def health():
        return {"status": "UP"}

    @app.get("/metrics")
    async def prometheus_metrics(request: Request):
        await asyncio.to_thread(service_of(request).status)
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    @app.post("/api/ai/vision/detect")
    async def detect(request: Request, image: UploadFile = File(...), cameraId: str | None = Form(default=None)):
        data = await image.read(MAX_UPLOAD_BYTES + 1)
        if len(data) > MAX_UPLOAD_BYTES:
            raise ApiError(413, "IMAGE_TOO_LARGE", "이미지는 10MB 이하여야 합니다.")
        try:
            return await asyncio.to_thread(service_of(request).detect, data, cameraId)
        except InvalidImage as error:
            raise ApiError(400, "INVALID_IMAGE", f"이미지를 해석할 수 없습니다: {error}") from error
        except DetectorUnavailable as error:
            raise ApiError(503, "DETECTOR_UNAVAILABLE", f"사람 탐지 모델을 사용할 수 없습니다: {error}") from error

    @app.post("/api/ai/vision/simulate")
    async def simulate(body: SimulateRequest, request: Request):
        return await asyncio.to_thread(service_of(request).simulate, body.cameraId, body.zone, body.scenario)

    @app.get("/api/ai/vision/events")
    async def events(request: Request, limit: int = Query(default=50, ge=1, le=500)):
        return service_of(request).events.recent(limit)

    @app.get("/api/ai/vision/snapshots/{event_id}.jpg")
    async def snapshot(event_id: str, request: Request):
        path = service_of(request).events.snapshot_path(event_id)
        if path is None or not path.is_file():
            raise ApiError(404, "SNAPSHOT_NOT_FOUND", "스냅샷을 찾을 수 없습니다.", {"eventId": event_id})
        return FileResponse(path, media_type="image/jpeg")

    @app.get("/api/ai/vision/samples/{camera_id}/{scenario}.jpg")
    async def sample(camera_id: str, scenario: str, request: Request):
        if scenario.upper() not in SCENARIOS:
            raise ApiError(404, "SCENARIO_NOT_FOUND", "알 수 없는 시나리오입니다.", {"scenarios": list(SCENARIOS)})
        data = await asyncio.to_thread(service_of(request).sample_jpeg, camera_id, scenario.upper())
        return Response(data, media_type="image/jpeg")

    @app.get("/api/ai/vision/status")
    async def status(request: Request):
        return await asyncio.to_thread(service_of(request).status)

    return app
