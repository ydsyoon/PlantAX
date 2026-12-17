import math

from pymodbus.pdu.device import ModbusDeviceIdentification
from pymodbus.server import ModbusTcpServer
from pymodbus.simulator import DataType, SimData, SimDevice

from process_sim.engine import Snapshot
from process_sim.tags import MODBUS_HOLDING_REGISTER_TAGS

MODBUS_UNIT_ID = 1
REGISTER_SCALE = 10
UINT16_MAX = 65535


def encode_register(value: float) -> int:
    return max(0, min(UINT16_MAX, math.floor(value * REGISTER_SCALE + 0.5)))


def encode_registers(snapshot: Snapshot) -> list[int]:
    return [encode_register(snapshot.values[name]) for name in MODBUS_HOLDING_REGISTER_TAGS]


class GasDetectorRegisterBank:
    def __init__(self) -> None:
        self.registers: list[int] = [0] * len(MODBUS_HOLDING_REGISTER_TAGS)

    def update(self, snapshot: Snapshot) -> None:
        self.registers = encode_registers(snapshot)

    async def refresh_on_access(
        self,
        function_code: int,
        start_address: int,
        address: int,
        count: int,
        current_registers: list[int],
        set_values: list[int] | None,
    ) -> None:
        for offset, value in enumerate(self.registers):
            register_index = offset - start_address
            if 0 <= register_index < len(current_registers):
                current_registers[register_index] = value
        return None


def build_device(bank: GasDetectorRegisterBank) -> SimDevice:
    return SimDevice(
        id=MODBUS_UNIT_ID,
        simdata=[
            SimData(
                0,
                count=len(MODBUS_HOLDING_REGISTER_TAGS),
                values=0,
                datatype=DataType.UINT16,
                readonly=True,
            )
        ],
        identity=ModbusDeviceIdentification(
            info_name={"VendorName": "PlantAX", "ProductName": "process-sim gas detectors", "ModelName": "GD-10x"}
        ),
        action=bank.refresh_on_access,
    )


def create_modbus_server(bank: GasDetectorRegisterBank, host: str, port: int) -> ModbusTcpServer:
    return ModbusTcpServer(build_device(bank), address=(host, port))
