import math
from collections.abc import Sequence

import numpy as np

from plantax_ai_common.tags import TAG_SPECS

SyntheticFrame = dict[str, np.ndarray]

PUMP_BASE_VIB = 2.0
PUMP_VIB_GAIN = 2.55
PUMP_FAILURE_VIB = 7.1
PUMP_WARNING_PROGRESS = 0.375
DEFAULT_DEGRADATION_HOURS = 48.0

HEATER_OPTIMUM_O2 = 2.0
HEAT_DUTY_PER_FEED = 0.19
FUEL_LHV_GCAL_PER_T = 10.0
O2_TIME_CONSTANT_MIN = 10.0
FUEL_PRICE_KRW_PER_T = 650_000.0
CO2_FACTOR_T_PER_T = 3.15

_INVERSE_GRID_D = np.linspace(0.0, 1.0, 20001)


def degradation_curve(progress: np.ndarray | float) -> np.ndarray | float:
    d = np.clip(progress, 0.0, 1.0)
    return 0.3 * d + 0.7 * d**3


_INVERSE_GRID_F = degradation_curve(_INVERSE_GRID_D)


def inverse_degradation_curve(curve_value: np.ndarray | float) -> np.ndarray | float:
    return np.interp(np.clip(curve_value, 0.0, 1.0), _INVERSE_GRID_F, _INVERSE_GRID_D)


def pump_vibration(progress: np.ndarray | float) -> np.ndarray | float:
    return PUMP_BASE_VIB * (1.0 + PUMP_VIB_GAIN * degradation_curve(progress))


def pump_bearing_temperature(progress: np.ndarray | float) -> np.ndarray | float:
    return 65.0 + 25.0 * degradation_curve(progress)


def pump_motor_current(progress: np.ndarray | float) -> np.ndarray | float:
    return 120.0 + 8.0 * degradation_curve(progress)


def heater_efficiency(o2: np.ndarray | float) -> np.ndarray | float:
    o2_array = np.asarray(o2, dtype=float)
    lean = 92.0 - 1.7 * (o2_array - HEATER_OPTIMUM_O2)
    rich = 92.0 - 6.0 * (HEATER_OPTIMUM_O2 - o2_array) ** 2
    result = np.where(o2_array >= HEATER_OPTIMUM_O2, lean, rich)
    return float(result) if np.ndim(result) == 0 else result


def heater_co(o2: np.ndarray | float) -> np.ndarray | float:
    o2_array = np.asarray(o2, dtype=float)
    result = 30.0 + 2000.0 * np.maximum(0.0, 1.8 - o2_array) ** 2
    return float(result) if np.ndim(result) == 0 else result


def heater_flue_temperature(o2: np.ndarray | float) -> np.ndarray | float:
    o2_array = np.asarray(o2, dtype=float)
    result = 175.0 + 6.0 * (o2_array - HEATER_OPTIMUM_O2)
    return float(result) if np.ndim(result) == 0 else result


def heater_fuel_flow(feed_tph: np.ndarray | float, efficiency_pct: np.ndarray | float) -> np.ndarray | float:
    duty = np.asarray(feed_tph, dtype=float) * HEAT_DUTY_PER_FEED
    result = duty / (FUEL_LHV_GCAL_PER_T * np.asarray(efficiency_pct, dtype=float) / 100.0)
    return float(result) if np.ndim(result) == 0 else result


def naphtha_t95(top_temp, naphtha_draw_temp, reflux_ratio, feed_flow):
    return (
        168.0
        + 0.9 * (np.asarray(top_temp) - 121.0)
        + 0.6 * (np.asarray(naphtha_draw_temp) - 150.0)
        - 4.0 * (np.asarray(reflux_ratio) - 1.5)
        + 0.02 * (np.asarray(feed_flow) - 450.0)
    )


def _sigma(tag: str, noise_scale: float) -> float:
    return TAG_SPECS[tag].noise_sigma * noise_scale


def _ornstein_uhlenbeck(rng: np.random.Generator, count: int, amplitude: float, correlation_samples: float) -> np.ndarray:
    if amplitude <= 0.0:
        return np.zeros(count)
    phi = math.exp(-1.0 / max(correlation_samples, 1.0))
    innovation = amplitude * math.sqrt(1.0 - phi * phi)
    series = np.empty(count)
    state = rng.normal(0.0, amplitude)
    for index in range(count):
        state = phi * state + rng.normal(0.0, innovation)
        series[index] = state
    return series


def _flow_profile(rng: np.random.Generator, hours: np.ndarray, profile: str, sample_sim_s: float) -> np.ndarray:
    count = len(hours)
    if profile == "steady":
        return np.full(count, 450.0)
    if profile == "bypass":
        ramp_h = 0.5
        start_h = hours[0] + (hours[-1] - hours[0]) * 0.3
        fraction = np.clip((hours - start_h) / ramp_h, 0.0, 1.0)
        return 450.0 - 70.0 * fraction
    levels = np.full(count, 450.0)
    position = 0
    samples_per_hour = 3600.0 / sample_sim_s
    current = 450.0
    while position < count:
        segment = int(rng.uniform(2.0, 8.0) * samples_per_hour)
        target = rng.choice([450.0, 450.0, 445.0, 455.0, 380.0, 400.0, 465.0])
        ramp = max(1, int(0.5 * samples_per_hour))
        stop = min(count, position + segment)
        ramp_stop = min(stop, position + ramp)
        levels[position:ramp_stop] = np.linspace(current, target, ramp_stop - position, endpoint=False)
        levels[ramp_stop:stop] = target
        current = target
        position = stop
    return levels


def simulate_pump(
    hours: float,
    seed: int = 42,
    sample_sim_s: float = 60.0,
    degradation_start_h: float | None = None,
    degradation_duration_h: float = DEFAULT_DEGRADATION_HOURS,
    noise_scale: float = 1.0,
    flow_profile: str = "steady",
    drift: bool = False,
    start_sim_h: float = 0.0,
) -> SyntheticFrame:
    rng = np.random.default_rng(seed)
    count = int(round(hours * 3600.0 / sample_sim_s))
    sim_hours = start_sim_h + np.arange(count) * sample_sim_s / 3600.0
    if degradation_start_h is None:
        progress = np.zeros(count)
    else:
        progress = np.clip((sim_hours - degradation_start_h) / degradation_duration_h, 0.0, 1.0)
    failed = progress >= 1.0
    flow = _flow_profile(rng, sim_hours, flow_profile, sample_sim_s)
    flow = np.where(failed, 0.0, flow)
    drift_samples = 3.0 * 3600.0 / sample_sim_s
    vib_drift = _ornstein_uhlenbeck(rng, count, 0.06, drift_samples) if drift else np.zeros(count)
    brg_drift = _ornstein_uhlenbeck(rng, count, 0.6, drift_samples) if drift else np.zeros(count)
    cur_drift = _ornstein_uhlenbeck(rng, count, 0.6, drift_samples) if drift else np.zeros(count)
    vib = np.where(failed, PUMP_FAILURE_VIB, pump_vibration(progress) + vib_drift)
    brg = pump_bearing_temperature(progress) + brg_drift
    current = pump_motor_current(progress) + cur_drift
    discharge = np.where(failed, 0.5, 15.0 + 0.01 * (flow - 450.0))
    return {
        "simClockH": sim_hours,
        "progress": progress,
        "failed": failed,
        "P-101.VIB": vib + rng.normal(0.0, _sigma("P-101.VIB", noise_scale), count),
        "P-101.BRG_TEMP": brg + rng.normal(0.0, _sigma("P-101.BRG_TEMP", noise_scale), count),
        "P-101.CURRENT": current + rng.normal(0.0, _sigma("P-101.CURRENT", noise_scale), count),
        "P-101.FLOW": flow + rng.normal(0.0, _sigma("P-101.FLOW", noise_scale), count) * (~failed),
        "P-101.DISCH_PRESS": discharge + rng.normal(0.0, _sigma("P-101.DISCH_PRESS", noise_scale), count),
    }


def simulate_heater(
    hours: float,
    seed: int = 42,
    sample_sim_s: float = 60.0,
    o2_setpoints: Sequence[tuple[float, float]] | None = None,
    o2_range: tuple[float, float] = (1.2, 5.5),
    hold_hours: tuple[float, float] = (1.0, 3.0),
    noise_scale: float = 1.0,
) -> SyntheticFrame:
    rng = np.random.default_rng(seed)
    count = int(round(hours * 3600.0 / sample_sim_s))
    sim_hours = np.arange(count) * sample_sim_s / 3600.0
    setpoint = np.empty(count)
    if o2_setpoints:
        schedule = sorted(o2_setpoints)
        for index, hour in enumerate(sim_hours):
            active = schedule[0][1]
            for start, value in schedule:
                if hour >= start:
                    active = value
            setpoint[index] = active
    else:
        position = 0
        samples_per_hour = 3600.0 / sample_sim_s
        while position < count:
            span = max(1, int(rng.uniform(*hold_hours) * samples_per_hour))
            setpoint[position : position + span] = rng.uniform(*o2_range)
            position += span
    alpha = 1.0 - math.exp(-(sample_sim_s / 60.0) / O2_TIME_CONSTANT_MIN)
    o2 = np.empty(count)
    state = setpoint[0]
    for index in range(count):
        state = state + alpha * (setpoint[index] - state)
        o2[index] = state
    feed = 450.0 + _ornstein_uhlenbeck(rng, count, 4.0, 2.0 * 3600.0 / sample_sim_s)
    efficiency = heater_efficiency(o2)
    fuel = heater_fuel_flow(feed, efficiency)
    return {
        "simClockH": sim_hours,
        "H-101.O2_SP": setpoint,
        "H-101.O2_TRUE": o2,
        "H-101.EFFICIENCY_TRUE": efficiency,
        "H-101.O2": o2 + rng.normal(0.0, _sigma("H-101.O2", noise_scale), count),
        "H-101.FLUE_TEMP": heater_flue_temperature(o2) + rng.normal(0.0, _sigma("H-101.FLUE_TEMP", noise_scale), count),
        "H-101.CO": heater_co(o2) + rng.normal(0.0, _sigma("H-101.CO", noise_scale), count),
        "H-101.EFFICIENCY": efficiency + rng.normal(0.0, _sigma("H-101.EFFICIENCY", noise_scale), count),
        "H-101.FUEL_FLOW": fuel + rng.normal(0.0, _sigma("H-101.FUEL_FLOW", noise_scale), count),
        "H-101.OUTLET_TEMP": 360.0 + rng.normal(0.0, _sigma("H-101.OUTLET_TEMP", noise_scale), count),
        "C-101.FEED_FLOW": feed + rng.normal(0.0, _sigma("C-101.FEED_FLOW", noise_scale), count),
    }


def simulate_column(
    samples: int,
    seed: int = 42,
    bypass_fraction: float = 0.15,
    noise_scale: float = 1.0,
    lab_noise_sigma: float = 0.4,
) -> SyntheticFrame:
    rng = np.random.default_rng(seed)
    bypass = rng.random(samples) < bypass_fraction
    feed = np.where(bypass, rng.normal(380.0, 6.0, samples), rng.uniform(430.0, 470.0, samples))
    top_temp = rng.uniform(118.0, 124.0, samples) + np.where(bypass, 3.0, 0.0)
    draw_temp = rng.uniform(145.0, 155.0, samples) + np.where(bypass, 4.0, 0.0)
    reflux_ratio = rng.uniform(1.3, 1.7, samples) - np.where(bypass, 0.15, 0.0)
    top_press = rng.uniform(1.1, 1.3, samples)
    outlet_temp = rng.uniform(355.0, 365.0, samples)
    naphtha_flow = feed * np.where(bypass, 0.14, 0.15)
    reflux_flow = reflux_ratio * naphtha_flow
    tray10 = 180.0 + 0.7 * (top_temp - 121.0) + 0.4 * (draw_temp - 150.0) + rng.normal(0.0, 0.8, samples)
    tray20 = 250.0 + 0.4 * (top_temp - 121.0) + 0.3 * (outlet_temp - 360.0) + rng.normal(0.0, 0.8, samples)
    bottom = 345.0 + 0.6 * (outlet_temp - 360.0) + rng.normal(0.0, 0.8, samples)
    truth = naphtha_t95(top_temp, draw_temp, reflux_ratio, feed)
    clean = {
        "C-101.FEED_FLOW": feed,
        "C-101.TOP_TEMP": top_temp,
        "C-101.TOP_PRESS": top_press,
        "C-101.REFLUX_FLOW": reflux_flow,
        "C-101.REFLUX_RATIO": reflux_ratio,
        "C-101.TRAY10_TEMP": tray10,
        "C-101.TRAY20_TEMP": tray20,
        "C-101.BOTTOM_TEMP": bottom,
        "C-101.NAPHTHA_DRAW_TEMP": draw_temp,
        "C-101.NAPHTHA_FLOW": naphtha_flow,
        "H-101.OUTLET_TEMP": outlet_temp,
    }
    frame: SyntheticFrame = {tag: values + rng.normal(0.0, _sigma(tag, noise_scale), samples) for tag, values in clean.items()}
    frame["bypass"] = bypass
    frame["NAPHTHA_T95_TRUE"] = truth
    frame["NAPHTHA_T95"] = truth + rng.normal(0.0, lab_noise_sigma, samples)
    return frame


def frame_to_snapshots(frame: SyntheticFrame, tags: Sequence[str], start_ts_ms: int, real_interval_ms: int = 1000) -> list[dict]:
    count = len(frame["simClockH"])
    snapshots = []
    for index in range(count):
        snapshots.append(
            {
                "ts": start_ts_ms + index * real_interval_ms,
                "simClockH": float(frame["simClockH"][index]),
                "values": {tag: float(frame[tag][index]) for tag in tags},
            }
        )
    return snapshots


def snapshot_to_sparkplug(snapshot: dict, seq: int, historical: bool = False) -> dict:
    document = {
        "timestamp": snapshot["ts"],
        "seq": seq % 256,
        "site": "ULSAN",
        "edge": "edge-01",
        "device": "CDU",
        "simClockH": snapshot["simClockH"],
        "metrics": [
            {"name": tag, "timestamp": snapshot["ts"], "dataType": "Double", "value": value, "quality": "GOOD"}
            for tag, value in snapshot["values"].items()
        ],
    }
    if historical:
        document["historical"] = True
    return document


NOMINAL_VALUES: dict[str, float] = {
    "C-101.FEED_FLOW": 450.0,
    "C-101.TOP_TEMP": 121.0,
    "C-101.TOP_PRESS": 1.2,
    "C-101.REFLUX_FLOW": 101.25,
    "C-101.REFLUX_RATIO": 1.5,
    "C-101.TRAY10_TEMP": 180.0,
    "C-101.TRAY20_TEMP": 250.0,
    "C-101.BOTTOM_TEMP": 345.0,
    "C-101.NAPHTHA_DRAW_TEMP": 150.0,
    "C-101.LPG_FLOW": 11.25,
    "C-101.NAPHTHA_FLOW": 67.5,
    "C-101.KERO_FLOW": 54.0,
    "C-101.DIESEL_FLOW": 112.5,
    "C-101.RESID_FLOW": 203.4,
    "H-101.OUTLET_TEMP": 360.0,
    "H-101.FUEL_FLOW": 9.65,
    "H-101.O2": 4.0,
    "H-101.FLUE_TEMP": 187.0,
    "H-101.CO": 30.0,
    "H-101.EFFICIENCY": 88.6,
    "P-101.FLOW": 450.0,
    "P-101.DISCH_PRESS": 15.0,
    "P-101.VIB": 2.0,
    "P-101.BRG_TEMP": 65.0,
    "P-101.CURRENT": 120.0,
}


def nominal_operation(tags: Sequence[str], samples: int = 5000, seed: int = 42, noise_scale: float = 1.0) -> SyntheticFrame:
    rng = np.random.default_rng(seed)
    return {tag: NOMINAL_VALUES[tag] + rng.normal(0.0, _sigma(tag, noise_scale), samples) for tag in tags}
