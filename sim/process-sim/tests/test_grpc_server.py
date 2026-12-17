import asyncio

import grpc
import pytest

from plantsim.v1 import plantsim_pb2, plantsim_pb2_grpc
from process_sim.engine import SimulationEngine
from process_sim.grpc_server import create_grpc_server
from process_sim.runtime import SimulationRuntime


async def run_with_server(runtime: SimulationRuntime, scenario):
    server, port = create_grpc_server(runtime, "127.0.0.1:0")
    await server.start()
    try:
        async with grpc.aio.insecure_channel(f"127.0.0.1:{port}") as channel:
            return await asyncio.wait_for(scenario(plantsim_pb2_grpc.PlantSimStub(channel)), timeout=10)
    finally:
        await server.stop(grace=None)


@pytest.fixture
def runtime(clock) -> SimulationRuntime:
    return SimulationRuntime(SimulationEngine(seed=42, wall_clock_ms=clock))


def test_get_tag_meta_excludes_gas_detectors(runtime: SimulationRuntime):
    async def scenario(stub):
        return await stub.GetTagMeta(plantsim_pb2.TagMetaRequest())

    meta = asyncio.run(run_with_server(runtime, scenario))
    names = [tag.name for tag in meta.tags]
    assert len(names) == 25
    assert not any(name.startswith("GD-") for name in names)
    vib = next(tag for tag in meta.tags if tag.name == "P-101.VIB")
    assert vib.unit == "mm/s"
    assert vib.uom == "mm/s"
    assert vib.equipment == "P-101"
    assert vib.HasField("lo") and vib.lo == 1.8
    assert vib.HasField("hi") and vib.hi == 2.3


def test_stream_tags_pushes_each_snapshot(runtime: SimulationRuntime):
    async def scenario(stub):
        call = stub.StreamTags(plantsim_pb2.StreamTagsRequest(interval_ms=1000))
        first = await call.read()
        while runtime.subscriber_count == 0:
            await asyncio.sleep(0.01)
        runtime.publish_tick()
        second = await call.read()
        call.cancel()
        return first, second

    first, second = asyncio.run(run_with_server(runtime, scenario))
    assert first.sim_time_ms == 0
    assert second.sim_time_ms == 60_000
    assert second.sim_clock_h == pytest.approx(60_000 / 3_600_000)
    assert second.ts - first.ts == 1000
    assert len(second.values) == 25
    assert "P-101.VIB" in second.values
    assert not any(name.startswith("GD-") for name in second.values)


def test_stream_tags_respects_longer_interval(runtime: SimulationRuntime):
    async def scenario(stub):
        call = stub.StreamTags(plantsim_pb2.StreamTagsRequest(interval_ms=3000))
        first = await call.read()
        while runtime.subscriber_count == 0:
            await asyncio.sleep(0.01)
        for _ in range(6):
            runtime.publish_tick()
        second = await call.read()
        third = await call.read()
        call.cancel()
        return first, second, third

    first, second, third = asyncio.run(run_with_server(runtime, scenario))
    assert second.ts - first.ts == 3000
    assert third.ts - second.ts == 3000
