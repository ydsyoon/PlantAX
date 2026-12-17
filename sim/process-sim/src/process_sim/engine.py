import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from process_sim import physics
from process_sim.errors import SimulationError
from process_sim.tags import (
    ALL_TAGS,
    GAS_DETECTOR_IDS,
    GAS_TYPES,
    gas_tag_name,
)

MIN_TIME_SCALE = 1.0
MAX_TIME_SCALE = 3600.0
DEFAULT_TIME_SCALE = 60.0
DEFAULT_SEED = 42
VALUE_DECIMALS = 4

O2_SETPOINT_KEY = "H-101.O2_SP"
FEED_SETPOINT_KEY = "C-101.FEED_SP"
SETPOINT_LIMITS = {
    O2_SETPOINT_KEY: (0.5, 10.0),
    FEED_SETPOINT_KEY: (0.0, 600.0),
}
DEFAULT_SETPOINTS = {
    O2_SETPOINT_KEY: physics.DEFAULT_O2_SETPOINT,
    FEED_SETPOINT_KEY: physics.NOMINAL_FEED_TPH,
}
PRODUCT_TAGS = {
    "LPG": "C-101.LPG_FLOW",
    "NAPHTHA": "C-101.NAPHTHA_FLOW",
    "KERO": "C-101.KERO_FLOW",
    "DIESEL": "C-101.DIESEL_FLOW",
    "RESID": "C-101.RESID_FLOW",
}
TRIP_ZEROED_TAGS = frozenset(
    {
        "C-101.FEED_FLOW",
        "P-101.FLOW",
        "C-101.REFLUX_FLOW",
        "H-101.FUEL_FLOW",
        "P-101.CURRENT",
        "P-101.VIB",
        *PRODUCT_TAGS.values(),
    }
)


def current_epoch_ms() -> int:
    return time.time_ns() // 1_000_000


@dataclass(frozen=True, slots=True)
class Snapshot:
    ts: int
    sim_time_ms: int
    sim_clock_h: float
    values: dict[str, float]

    def to_rest(self) -> dict:
        return {
            "ts": self.ts,
            "simTimeMs": self.sim_time_ms,
            "simClockH": self.sim_clock_h,
            "values": dict(self.values),
        }

    def process_values(self) -> dict[str, float]:
        return {name: value for name, value in self.values.items() if not name.startswith("GD-")}


@dataclass(frozen=True, slots=True)
class LabSample:
    sample_id: str
    sample_ts: int
    sim_clock_h: float
    t95: float

    def to_rest(self) -> dict:
        return {
            "sampleId": self.sample_id,
            "sampleTs": self.sample_ts,
            "simClockH": self.sim_clock_h,
            "t95": self.t95,
        }


@dataclass(slots=True)
class GasLeak:
    detector_id: str
    gas: str
    peak: float
    duration_sim_min: float
    start_sim_time_ms: int

    def elapsed_sim_min(self, sim_time_ms: int) -> float:
        return (sim_time_ms - self.start_sim_time_ms) / 60_000.0

    def is_finished(self, sim_time_ms: int) -> bool:
        return self.elapsed_sim_min(sim_time_ms) >= self.duration_sim_min

    def deviation(self, sim_time_ms: int) -> float:
        shape = physics.gas_leak_shape(self.elapsed_sim_min(sim_time_ms), self.duration_sim_min)
        return (self.peak - physics.GAS_BASELINES[self.gas]) * shape

    def to_rest(self, sim_time_ms: int) -> dict:
        return {
            "detectorId": self.detector_id,
            "gas": self.gas,
            "peak": self.peak,
            "durationSimMin": self.duration_sim_min,
            "elapsedSimMin": round(self.elapsed_sim_min(sim_time_ms), 3),
        }


class SimulationEngine:
    def __init__(
        self,
        seed: int = DEFAULT_SEED,
        time_scale: float = DEFAULT_TIME_SCALE,
        wall_clock_ms: Callable[[], int] = current_epoch_ms,
        noise_enabled: bool = True,
    ) -> None:
        self._lock = threading.RLock()
        self._wall_clock_ms = wall_clock_ms
        self._noise_enabled = noise_enabled
        tag_seed, lab_seed = np.random.SeedSequence(seed).spawn(2)
        self._tag_rng = np.random.default_rng(tag_seed)
        self._lab_rng = np.random.default_rng(lab_seed)
        self.seed = seed
        self.time_scale = self._validated_time_scale(time_scale)
        self.sim_time_ms = 0
        self.tick_count = 0
        self._lab_samples: list[LabSample] = []
        self._next_lab_due_ms = 0
        self._reset_process_state()
        self._latest_snapshot = self._build_snapshot()
        self._collect_due_lab_samples()

    def _reset_process_state(self) -> None:
        self.setpoints = dict(DEFAULT_SETPOINTS)
        self.o2_percent = physics.DEFAULT_O2_SETPOINT
        self.feed_base_tph = physics.NOMINAL_FEED_TPH
        self.bypass_active = False
        self.bypass_progress = 0.0
        self.pump_degradation_active = False
        self.pump_degradation_progress = 0.0
        self.pump_degradation_hours = physics.PUMP_DEFAULT_DEGRADATION_HOURS
        self.pump_tripped = False
        self.meter_fault_active = False
        self.gas_leaks: list[GasLeak] = []

    @staticmethod
    def _validated_time_scale(scale: float) -> float:
        if not MIN_TIME_SCALE <= scale <= MAX_TIME_SCALE:
            raise SimulationError(
                "INVALID_TIME_SCALE",
                f"timeScale must be between {MIN_TIME_SCALE:g} and {MAX_TIME_SCALE:g}",
                422,
                {"scale": scale},
            )
        return float(scale)

    @property
    def sim_clock_h(self) -> float:
        return self.sim_time_ms / 3_600_000.0

    @property
    def latest_snapshot(self) -> Snapshot:
        with self._lock:
            return self._latest_snapshot

    def tick(self) -> Snapshot:
        with self._lock:
            return self.step(self.time_scale)

    def step(self, dt_seconds: float) -> Snapshot:
        with self._lock:
            self.sim_time_ms += round(dt_seconds * 1000.0)
            self.tick_count += 1
            self._integrate(dt_seconds)
            self._latest_snapshot = self._build_snapshot()
            self._collect_due_lab_samples()
            self.gas_leaks = [leak for leak in self.gas_leaks if not leak.is_finished(self.sim_time_ms)]
            return self._latest_snapshot

    def advance_sim_hours(self, hours: float) -> Snapshot:
        with self._lock:
            remaining_seconds = hours * physics.SECONDS_PER_HOUR
            snapshot = self._latest_snapshot
            while remaining_seconds > 1e-9:
                dt_seconds = min(self.time_scale, remaining_seconds)
                snapshot = self.step(dt_seconds)
                remaining_seconds -= dt_seconds
            return snapshot

    def _integrate(self, dt_seconds: float) -> None:
        self.o2_percent = physics.first_order_lag(
            self.o2_percent,
            self.setpoints[O2_SETPOINT_KEY],
            dt_seconds,
            physics.O2_LAG_TIME_CONSTANT_SECONDS,
        )
        bypass_target = 1.0 if self.bypass_active else 0.0
        self.bypass_progress = physics.move_toward(
            self.bypass_progress, bypass_target, dt_seconds / physics.BYPASS_RAMP_SIM_SECONDS
        )
        self.feed_base_tph = physics.move_toward(
            self.feed_base_tph,
            self.setpoints[FEED_SETPOINT_KEY],
            physics.FEED_RAMP_RATE_TPH_PER_SECOND * dt_seconds,
        )
        if self.pump_degradation_active and not self.pump_tripped:
            increment = dt_seconds / (self.pump_degradation_hours * physics.SECONDS_PER_HOUR)
            self.pump_degradation_progress = min(1.0, self.pump_degradation_progress + increment)
            if self.pump_degradation_progress >= 1.0:
                self.pump_tripped = True

    @property
    def feed_tph(self) -> float:
        if self.pump_tripped:
            return 0.0
        return self.feed_base_tph + self.bypass_progress * (physics.BYPASS_FEED_TPH - self.feed_base_tph)

    def true_process_values(self) -> dict[str, float]:
        bypass = self.bypass_progress
        feed = self.feed_tph
        yields = physics.product_yields(bypass)
        products = {product: feed * fraction for product, fraction in yields.items()}
        resid_meter_gain = (1.0 + physics.METER_FAULT_RESID_BIAS) if self.meter_fault_active else 1.0
        indicated_resid = products["RESID"] * resid_meter_gain
        reflux_ratio = physics.NOMINAL_REFLUX_RATIO + physics.BYPASS_REFLUX_RATIO_DELTA * bypass
        o2 = self.o2_percent
        degradation = self.pump_degradation_progress
        values = {
            "C-101.FEED_FLOW": feed,
            "C-101.TOP_TEMP": physics.NOMINAL_TOP_TEMP + physics.BYPASS_TOP_TEMP_DELTA * bypass,
            "C-101.TOP_PRESS": physics.NOMINAL_TOP_PRESS,
            "C-101.REFLUX_FLOW": reflux_ratio * products["NAPHTHA"],
            "C-101.REFLUX_RATIO": reflux_ratio,
            "C-101.TRAY10_TEMP": physics.NOMINAL_TRAY10_TEMP + physics.BYPASS_TRAY10_TEMP_DELTA * bypass,
            "C-101.TRAY20_TEMP": physics.NOMINAL_TRAY20_TEMP + physics.BYPASS_TRAY20_TEMP_DELTA * bypass,
            "C-101.BOTTOM_TEMP": physics.NOMINAL_HEATER_OUTLET_TEMP - physics.HEATER_TO_BOTTOM_TEMP_DROP,
            "C-101.NAPHTHA_DRAW_TEMP": physics.NOMINAL_NAPHTHA_DRAW_TEMP + physics.BYPASS_NAPHTHA_DRAW_TEMP_DELTA * bypass,
            "C-101.LPG_FLOW": products["LPG"],
            "C-101.NAPHTHA_FLOW": products["NAPHTHA"],
            "C-101.KERO_FLOW": products["KERO"],
            "C-101.DIESEL_FLOW": products["DIESEL"],
            "C-101.RESID_FLOW": indicated_resid,
            "H-101.OUTLET_TEMP": physics.NOMINAL_HEATER_OUTLET_TEMP,
            "H-101.FUEL_FLOW": physics.heater_fuel_flow(feed, o2),
            "H-101.O2": o2,
            "H-101.FLUE_TEMP": physics.heater_flue_temperature(o2),
            "H-101.CO": physics.heater_co_ppm(o2),
            "H-101.EFFICIENCY": physics.heater_efficiency(o2),
            "P-101.FLOW": feed,
            "P-101.DISCH_PRESS": physics.pump_discharge_pressure(degradation),
            "P-101.VIB": physics.pump_vibration(degradation),
            "P-101.BRG_TEMP": physics.pump_bearing_temperature(degradation),
            "P-101.CURRENT": physics.pump_motor_current(degradation),
        }
        if self.pump_tripped:
            values["P-101.VIB"] = physics.PUMP_FAILURE_VIBRATION
            values["P-101.CURRENT"] = 0.0
            values["P-101.DISCH_PRESS"] = physics.PUMP_TRIPPED_DISCHARGE_PRESSURE
        return values

    def true_gas_values(self) -> dict[str, float]:
        values: dict[str, float] = {}
        for detector_id in GAS_DETECTOR_IDS:
            excess = {gas: 0.0 for gas in GAS_TYPES}
            for leak in self.gas_leaks:
                if leak.detector_id == detector_id:
                    excess[leak.gas] += leak.deviation(self.sim_time_ms)
            oxygen = physics.GAS_BASELINES["O2"] + excess["O2"]
            values[gas_tag_name(detector_id, "H2S")] = max(0.0, physics.GAS_BASELINES["H2S"] + excess["H2S"])
            values[gas_tag_name(detector_id, "LEL")] = min(100.0, max(0.0, physics.GAS_BASELINES["LEL"] + excess["LEL"]))
            values[gas_tag_name(detector_id, "O2")] = max(
                0.0, physics.oxygen_after_displacement(oxygen, excess["LEL"], excess["H2S"])
            )
        return values

    def _build_snapshot(self) -> Snapshot:
        true_values = self.true_process_values() | self.true_gas_values()
        exact_tags = TRIP_ZEROED_TAGS if self.pump_tripped else frozenset()
        noise = self._tag_rng.standard_normal(len(ALL_TAGS))
        values: dict[str, float] = {}
        for index, tag in enumerate(ALL_TAGS):
            value = true_values[tag.name]
            if self._noise_enabled and tag.name not in exact_tags:
                value += tag.noise_sigma * float(noise[index])
            values[tag.name] = round(max(0.0, value), VALUE_DECIMALS)
        return Snapshot(
            ts=self._wall_clock_ms(),
            sim_time_ms=self.sim_time_ms,
            sim_clock_h=self.sim_clock_h,
            values=values,
        )

    def true_t95(self) -> float:
        values = self.true_process_values()
        return physics.naphtha_t95(
            values["C-101.TOP_TEMP"],
            values["C-101.NAPHTHA_DRAW_TEMP"],
            values["C-101.REFLUX_RATIO"],
            values["C-101.FEED_FLOW"],
        )

    def _collect_due_lab_samples(self) -> None:
        interval_ms = round(physics.LAB_SAMPLE_INTERVAL_SIM_HOURS * 3_600_000)
        while self.sim_time_ms >= self._next_lab_due_ms:
            noise = physics.T95_NOISE_SIGMA * float(self._lab_rng.standard_normal()) if self._noise_enabled else 0.0
            sample = LabSample(
                sample_id=f"LAB-{len(self._lab_samples) + 1:06d}",
                sample_ts=self._latest_snapshot.ts,
                sim_clock_h=self.sim_clock_h,
                t95=round(self.true_t95() + noise, 2),
            )
            self._lab_samples.append(sample)
            self._next_lab_due_ms += interval_ms

    def latest_lab_sample(self) -> LabSample:
        with self._lock:
            if not self._lab_samples:
                raise SimulationError("LAB_SAMPLE_NOT_FOUND", "no lab sample has been taken yet", 404)
            return self._lab_samples[-1]

    def lab_samples(self, limit: int) -> list[LabSample]:
        with self._lock:
            return list(reversed(self._lab_samples[-limit:])) if limit > 0 else []

    @property
    def lab_sample_count(self) -> int:
        return len(self._lab_samples)

    def set_time_scale(self, scale: float) -> dict:
        with self._lock:
            self.time_scale = self._validated_time_scale(scale)
            return self.state()

    def apply_setpoints(self, requested: dict[str, float]) -> dict:
        with self._lock:
            unknown = sorted(set(requested) - set(SETPOINT_LIMITS))
            if unknown:
                raise SimulationError(
                    "UNKNOWN_SETPOINT",
                    "unknown setpoint key",
                    422,
                    {"unknown": unknown, "allowed": sorted(SETPOINT_LIMITS)},
                )
            for key, value in requested.items():
                low, high = SETPOINT_LIMITS[key]
                if not low <= value <= high:
                    raise SimulationError(
                        "SETPOINT_OUT_OF_RANGE",
                        f"{key} must be between {low:g} and {high:g}",
                        422,
                        {"key": key, "value": value, "lo": low, "hi": high},
                    )
            for key, value in requested.items():
                self.setpoints[key] = float(value)
            return self.state()

    def start_pump_degradation(self, duration_sim_hours: float) -> dict:
        with self._lock:
            if duration_sim_hours <= 0:
                raise SimulationError(
                    "INVALID_DURATION", "durationSimHours must be positive", 422, {"durationSimHours": duration_sim_hours}
                )
            self.pump_degradation_hours = float(duration_sim_hours)
            self.pump_degradation_active = True
            return self.state()

    def repair_pump(self) -> dict:
        with self._lock:
            self.pump_degradation_active = False
            self.pump_degradation_progress = 0.0
            self.pump_tripped = False
            return self.state()

    def set_bypass(self, active: bool) -> dict:
        with self._lock:
            self.bypass_active = active
            return self.state()

    def start_gas_leak(self, detector_id: str, gas: str, peak: float, duration_sim_min: float) -> dict:
        with self._lock:
            if detector_id not in GAS_DETECTOR_IDS:
                raise SimulationError(
                    "UNKNOWN_DETECTOR", "unknown gas detector", 422, {"detectorId": detector_id, "allowed": list(GAS_DETECTOR_IDS)}
                )
            if gas not in GAS_TYPES:
                raise SimulationError("UNKNOWN_GAS", "unknown gas type", 422, {"gas": gas, "allowed": list(GAS_TYPES)})
            if duration_sim_min <= 0 or peak < 0:
                raise SimulationError(
                    "INVALID_GAS_LEAK",
                    "peak must be >= 0 and durationSimMin must be positive",
                    422,
                    {"peak": peak, "durationSimMin": duration_sim_min},
                )
            self.gas_leaks.append(GasLeak(detector_id, gas, float(peak), float(duration_sim_min), self.sim_time_ms))
            return self.state()

    def set_meter_fault(self, active: bool) -> dict:
        with self._lock:
            self.meter_fault_active = active
            return self.state()

    def reset(self) -> dict:
        with self._lock:
            self._reset_process_state()
            return self.state()

    def state(self) -> dict:
        with self._lock:
            return {
                "timeScale": self.time_scale,
                "simClockH": self.sim_clock_h,
                "scenarios": {
                    "pumpDegradation": {
                        "active": self.pump_degradation_active,
                        "progress": round(self.pump_degradation_progress, 6),
                        "durationSimHours": self.pump_degradation_hours,
                        "tripped": self.pump_tripped,
                    },
                    "bypass": {"active": self.bypass_active},
                    "gasLeaks": [leak.to_rest(self.sim_time_ms) for leak in self.gas_leaks],
                    "meterFault": {"active": self.meter_fault_active},
                },
                "setpoints": dict(self.setpoints),
            }
