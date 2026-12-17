import asyncio
import socket

import pytest
from pymodbus.client import AsyncModbusTcpClient

from process_sim.engine import SimulationEngine
from process_sim.modbus_server import (
    MODBUS_UNIT_ID,
    GasDetectorRegisterBank,
    create_modbus_server,
    encode_register,
    encode_registers,
)
from process_sim.runtime import SimulationRuntime


def free_tcp_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@pytest.mark.parametrize(
    ("value", "expected"),
    [(0.0, 0), (0.25, 3), (20.9, 209), (25.0, 250), (-0.4, 0), (12.34, 123), (7000.0, 65535)],
)
def test_encode_register_scales_by_ten_and_clamps(value: float, expected: int):
    assert encode_register(value) == expected


def test_register_bank_follows_published_snapshots(clock):
    engine = SimulationEngine(time_scale=60.0, wall_clock_ms=clock, noise_enabled=False)
    runtime = SimulationRuntime(engine)
    bank = GasDetectorRegisterBank()
    runtime.add_listener(bank.update)
    assert bank.registers == [2, 3, 209, 2, 3, 209]
    engine.start_gas_leak("GD-102", "H2S", 25.0, 60.0)
    for _ in range(10):
        runtime.publish_tick()
    assert bank.registers[3] == 250
    assert bank.registers == encode_registers(engine.latest_snapshot)


def test_modbus_tcp_server_serves_holding_registers(clock):
    engine = SimulationEngine(time_scale=60.0, wall_clock_ms=clock, noise_enabled=False)
    runtime = SimulationRuntime(engine)
    bank = GasDetectorRegisterBank()
    runtime.add_listener(bank.update)
    port = free_tcp_port()

    async def scenario():
        server = create_modbus_server(bank, "127.0.0.1", port)
        await server.serve_forever(background=True)
        client = AsyncModbusTcpClient("127.0.0.1", port=port, timeout=3)
        try:
            await client.connect()
            initial = await client.read_holding_registers(0, count=6, device_id=MODBUS_UNIT_ID)
            engine.start_gas_leak("GD-101", "LEL", 40.0, 60.0)
            for _ in range(10):
                runtime.publish_tick()
            updated = await client.read_holding_registers(0, count=6, device_id=MODBUS_UNIT_ID)
            single = await client.read_holding_registers(2, count=1, device_id=MODBUS_UNIT_ID)
            return initial.registers, updated.registers, single.registers
        finally:
            client.close()
            await server.shutdown()

    initial, updated, single = asyncio.run(scenario())
    assert initial == [2, 3, 209, 2, 3, 209]
    assert updated[1] == 400
    assert updated[2] < 209
    assert single == [updated[2]]
