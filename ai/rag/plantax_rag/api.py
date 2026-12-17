import asyncio
import json
import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response, StreamingResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException

from . import metrics
from .service import RagService, StreamEvent
from .settings import Settings

log = logging.getLogger(__name__)


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    k: int = Field(default=4, ge=1, le=10)


class PtwRiskRequest(BaseModel):
    equipmentId: str = Field(min_length=1, max_length=40)
    workType: Literal["HOT", "COLD", "CONFINED", "ELECTRICAL"]
    description: str = Field(default="", max_length=2000)


def error_body(code: str, message: str, details: dict | None = None) -> dict:
    return {"code": code, "message": message, "details": details or {}}


def format_sse(event: StreamEvent) -> str:
    if isinstance(event.data, str):
        payload = event.data
    else:
        payload = json.dumps(event.data, ensure_ascii=False)
    lines = payload.split("\n")
    return f"event: {event.event}\n" + "".join(f"data: {line}\n" for line in lines) + "\n"


def create_app(service_factory: Callable[[], RagService] | None = None, settings: Settings | None = None) -> FastAPI:
    resolved_settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        factory = service_factory or (lambda: RagService.from_settings(resolved_settings))
        service = await asyncio.to_thread(factory)
        app.state.service = service
        await service.startup()
        yield

    app = FastAPI(title="PlantAX ai-rag", version="1.0.0", lifespan=lifespan)

    def service_of(request: Request) -> RagService:
        return request.app.state.service

    @app.middleware("http")
    async def record_metrics(request: Request, call_next):
        started = time.perf_counter()
        response = await call_next(request)
        endpoint = request.url.path
        if endpoint not in ("/metrics", "/health"):
            metrics.REQUESTS.labels(endpoint=endpoint, status=str(response.status_code)).inc()
            metrics.LATENCY.labels(endpoint=endpoint).observe(time.perf_counter() - started)
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError):
        details = {"errors": json.loads(json.dumps(error.errors(), default=str))}
        return JSONResponse(status_code=422, content=error_body("VALIDATION_ERROR", "요청 형식이 올바르지 않습니다.", details))

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException):
        codes = {400: "BAD_REQUEST", 404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 503: "NOT_READY"}
        detail = (
            error.detail
            if isinstance(error.detail, dict)
            else error_body(codes.get(error.status_code, "HTTP_ERROR"), str(error.detail))
        )
        return JSONResponse(status_code=error.status_code, content=detail)

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, error: Exception):
        log.exception("unhandled error")
        return JSONResponse(status_code=500, content=error_body("INTERNAL_ERROR", str(error)))

    @app.get("/health")
    async def health():
        return {"status": "UP"}

    @app.get("/metrics")
    async def prometheus_metrics():
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    @app.post("/api/ai/rag/ask")
    async def ask(body: AskRequest, request: Request):
        return await service_of(request).ask(body.question, body.k)

    @app.post("/api/ai/rag/ask/stream")
    async def ask_stream(body: AskRequest, request: Request):
        service = service_of(request)

        async def events() -> AsyncIterator[str]:
            async for event in service.ask_stream(body.question, body.k):
                yield format_sse(event)

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    @app.post("/api/ai/rag/ptw-risk")
    async def ptw_risk(body: PtwRiskRequest, request: Request):
        return await service_of(request).ptw_risk(body.equipmentId.upper(), body.workType, body.description)

    @app.post("/api/ai/rag/ingest")
    async def ingest(request: Request):
        return await asyncio.to_thread(service_of(request).ingest)

    @app.get("/api/ai/rag/documents")
    async def documents(request: Request):
        return await asyncio.to_thread(service_of(request).documents)

    @app.get("/api/ai/rag/status")
    async def status(request: Request):
        return await asyncio.to_thread(service_of(request).status)

    return app
