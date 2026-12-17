import math
import time
from dataclasses import dataclass
from typing import Any

from plantax_ai_common.synthetic import CO2_FACTOR_T_PER_T, FUEL_PRICE_KRW_PER_T, NOMINAL_VALUES, heater_fuel_flow
from plantax_energy.model import CO_MAX_PPM, O2_MIN, HeaterModel
from plantax_energy.optimizer import OptimizationResult

SETPOINT_RESOLUTION = 0.1


@dataclass
class HeaterState:
    o2: float
    fuel_tph: float | None = None
    efficiency_pct: float | None = None
    flue_temp: float | None = None
    co_ppm: float | None = None
    feed_tph: float | None = None

    @classmethod
    def from_tags(cls, values: dict[str, float]) -> "HeaterState":
        return cls(
            o2=values.get("H-101.O2", NOMINAL_VALUES["H-101.O2"]),
            fuel_tph=values.get("H-101.FUEL_FLOW"),
            efficiency_pct=values.get("H-101.EFFICIENCY"),
            flue_temp=values.get("H-101.FLUE_TEMP"),
            co_ppm=values.get("H-101.CO"),
            feed_tph=values.get("C-101.FEED_FLOW"),
        )

    @classmethod
    def defaults(cls) -> "HeaterState":
        return cls.from_tags(dict(NOMINAL_VALUES))


def round_setpoint(o2: float, lower_bound: float) -> float:
    rounded = round(round(o2 / SETPOINT_RESOLUTION) * SETPOINT_RESOLUTION, 2)
    if rounded < lower_bound - 1e-9:
        rounded = round(math.ceil(lower_bound / SETPOINT_RESOLUTION - 1e-9) * SETPOINT_RESOLUTION, 2)
    return rounded


def build_recommendation(model: HeaterModel, state: HeaterState, optimum: OptimizationResult, source: str, co_max: float = CO_MAX_PPM, o2_min: float = O2_MIN) -> dict[str, Any]:
    flue_current = state.flue_temp if state.flue_temp is not None else float(model.expected_flue(state.o2))
    flue_residual = flue_current - float(model.expected_flue(state.o2))
    efficiency_model_current = model.efficiency(state.o2, flue_current)
    efficiency_current = state.efficiency_pct if state.efficiency_pct is not None else efficiency_model_current
    feed = state.feed_tph if state.feed_tph is not None else NOMINAL_VALUES["C-101.FEED_FLOW"]
    fuel_current = state.fuel_tph if state.fuel_tph is not None else float(heater_fuel_flow(feed, efficiency_current))
    co_current = state.co_ppm if state.co_ppm is not None else model.co(state.o2)
    recommended_o2 = round_setpoint(optimum.o2, optimum.o2_lower_bound)
    efficiency_recommended = model.efficiency(recommended_o2, float(model.expected_flue(recommended_o2)) + flue_residual)
    current_feasible = co_current <= co_max and state.o2 >= o2_min
    if efficiency_recommended <= efficiency_model_current and current_feasible:
        recommended_o2 = round(state.o2, 2)
        efficiency_recommended = efficiency_model_current
    fuel_recommended = fuel_current * efficiency_model_current / efficiency_recommended
    fuel_saving_tph = fuel_current - fuel_recommended
    fuel_tpd = round(fuel_saving_tph * 24.0, 1)
    return {
        "ts": int(time.time() * 1000),
        "current": {
            "o2": round(state.o2, 2),
            "fuelTph": round(fuel_current, 2),
            "efficiencyPct": round(efficiency_current, 1),
            "flueTemp": round(flue_current),
            "coPpm": round(co_current),
        },
        "recommended": {
            "o2": recommended_o2,
            "fuelTph": round(fuel_recommended, 2),
            "efficiencyPct": round(efficiency_recommended, 1),
            "coPpm": round(model.co(recommended_o2)),
        },
        "savings": {
            "fuelPct": round(fuel_saving_tph / fuel_current * 100.0, 1),
            "fuelTpd": fuel_tpd,
            "krwPerDay": int(round(fuel_tpd * FUEL_PRICE_KRW_PER_T)),
            "co2Tpd": round(fuel_tpd * CO2_FACTOR_T_PER_T, 1),
        },
        "constraints": {"coMaxPpm": co_max, "o2Min": o2_min},
        "modelVersion": model.version,
        "source": source,
        "solver": optimum.solver,
    }
