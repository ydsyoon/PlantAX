import asyncio
import contextlib
import logging

import uvicorn

from process_sim.config import Settings
from process_sim.engine import SimulationEngine
from process_sim.grpc_server import create_grpc_server
from process_sim.metrics import SimulationMetrics
from process_sim.modbus_server import GasDetectorRegisterBank, create_modbus_server
from process_sim.rest_api import create_app
from process_sim.runtime import SimulationRuntime

logger = logging.getLogger("process_sim")


async def serve(settings: Settings) -> None:
    engine = SimulationEngine(seed=settings.seed, time_scale=settings.time_scale)
    runtime = SimulationRuntime(engine)
    metrics = SimulationMetrics(engine)
    register_bank = GasDetectorRegisterBank()
    runtime.add_listener(metrics.observe)
    runtime.add_listener(register_bank.update)

    grpc_server, grpc_port = create_grpc_server(runtime, f"{settings.host}:{settings.grpc_port}")
    await grpc_server.start()
    modbus_server = create_modbus_server(register_bank, settings.host, settings.modbus_port)
    await modbus_server.serve_forever(background=True)
    rest_server = uvicorn.Server(
        uvicorn.Config(
            create_app(runtime, metrics),
            host=settings.host,
            port=settings.rest_port,
            log_level=settings.log_level,
            access_log=False,
        )
    )
    logger.info(
        "process-sim started rest=%s grpc=%s modbus=%s seed=%s timeScale=%s",
        settings.rest_port,
        grpc_port,
        settings.modbus_port,
        settings.seed,
        settings.time_scale,
    )
    tick_task = asyncio.create_task(runtime.run())
    try:
        await rest_server.serve()
    finally:
        tick_task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await tick_task
        await grpc_server.stop(grace=1.0)
        await modbus_server.shutdown()


def main() -> None:
    settings = Settings.from_environment()
    logging.basicConfig(level=settings.log_level.upper(), format="%(asctime)s %(levelname)s %(name)s %(message)s")
    asyncio.run(serve(settings))
