import os
from dataclasses import dataclass

from process_sim.engine import DEFAULT_SEED, DEFAULT_TIME_SCALE


@dataclass(frozen=True, slots=True)
class Settings:
    seed: int = DEFAULT_SEED
    time_scale: float = DEFAULT_TIME_SCALE
    host: str = "0.0.0.0"
    rest_port: int = 8100
    grpc_port: int = 50051
    modbus_port: int = 5020
    log_level: str = "info"

    @classmethod
    def from_environment(cls, environment: dict[str, str] | None = None) -> "Settings":
        env = os.environ if environment is None else environment
        return cls(
            seed=int(env.get("SIM_SEED", DEFAULT_SEED)),
            time_scale=float(env.get("SIM_TIME_SCALE", DEFAULT_TIME_SCALE)),
            host=env.get("SIM_HOST", "0.0.0.0"),
            rest_port=int(env.get("PORT", env.get("REST_PORT", 8100))),
            grpc_port=int(env.get("GRPC_PORT", 50051)),
            modbus_port=int(env.get("MODBUS_PORT", 5020)),
            log_level=env.get("LOG_LEVEL", "info").lower(),
        )
