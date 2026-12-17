import grpc

from plantsim.v1 import plantsim_pb2, plantsim_pb2_grpc
from process_sim.engine import Snapshot
from process_sim.runtime import SimulationRuntime
from process_sim.tags import PROCESS_TAGS

DEFAULT_STREAM_INTERVAL_MS = 1000
INTERVAL_TOLERANCE_MS = 50


def to_tag_snapshot(snapshot: Snapshot) -> plantsim_pb2.TagSnapshot:
    return plantsim_pb2.TagSnapshot(
        ts=snapshot.ts,
        sim_time_ms=snapshot.sim_time_ms,
        sim_clock_h=snapshot.sim_clock_h,
        values=snapshot.process_values(),
    )


def build_tag_meta_list() -> plantsim_pb2.TagMetaList:
    return plantsim_pb2.TagMetaList(
        tags=[
            plantsim_pb2.TagMeta(
                name=tag.name,
                unit=tag.unit,
                equipment=tag.equipment,
                description=tag.description,
                uom=tag.uom,
                lo=tag.lo,
                hi=tag.hi,
            )
            for tag in PROCESS_TAGS
        ]
    )


class PlantSimService(plantsim_pb2_grpc.PlantSimServicer):
    def __init__(self, runtime: SimulationRuntime) -> None:
        self._runtime = runtime

    async def StreamTags(self, request: plantsim_pb2.StreamTagsRequest, context: grpc.aio.ServicerContext):
        interval_ms = request.interval_ms if request.interval_ms > 0 else DEFAULT_STREAM_INTERVAL_MS
        queue = self._runtime.subscribe()
        try:
            latest = self._runtime.engine.latest_snapshot
            yield to_tag_snapshot(latest)
            last_sent_ts = latest.ts
            while True:
                snapshot = await queue.get()
                if snapshot.ts - last_sent_ts + INTERVAL_TOLERANCE_MS < interval_ms:
                    continue
                yield to_tag_snapshot(snapshot)
                last_sent_ts = snapshot.ts
        finally:
            self._runtime.unsubscribe(queue)

    async def GetTagMeta(self, request: plantsim_pb2.TagMetaRequest, context: grpc.aio.ServicerContext):
        return build_tag_meta_list()


def create_grpc_server(runtime: SimulationRuntime, bind_address: str) -> tuple[grpc.aio.Server, int]:
    server = grpc.aio.server()
    plantsim_pb2_grpc.add_PlantSimServicer_to_server(PlantSimService(runtime), server)
    bound_port = server.add_insecure_port(bind_address)
    return server, bound_port
