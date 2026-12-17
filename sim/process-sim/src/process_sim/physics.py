import math

SECONDS_PER_MINUTE = 60.0
SECONDS_PER_HOUR = 3600.0

NOMINAL_FEED_TPH = 450.0
BYPASS_FEED_TPH = 380.0
BYPASS_RAMP_SIM_SECONDS = 30.0 * SECONDS_PER_MINUTE
FEED_RAMP_RATE_TPH_PER_SECOND = (NOMINAL_FEED_TPH - BYPASS_FEED_TPH) / BYPASS_RAMP_SIM_SECONDS

NOMINAL_TOP_TEMP = 121.0
NOMINAL_TOP_PRESS = 1.2
NOMINAL_NAPHTHA_DRAW_TEMP = 150.0
NOMINAL_REFLUX_RATIO = 1.5
NOMINAL_TRAY10_TEMP = 180.0
NOMINAL_TRAY20_TEMP = 250.0
NOMINAL_HEATER_OUTLET_TEMP = 360.0
HEATER_TO_BOTTOM_TEMP_DROP = 15.0

BYPASS_TOP_TEMP_DELTA = 3.0
BYPASS_NAPHTHA_DRAW_TEMP_DELTA = 4.0
BYPASS_REFLUX_RATIO_DELTA = -0.15
BYPASS_TRAY10_TEMP_DELTA = 2.0
BYPASS_TRAY20_TEMP_DELTA = 1.0

MASS_LOSS_FRACTION = 0.003
BASE_YIELDS = {
    "LPG": 0.025,
    "NAPHTHA": 0.15,
    "KERO": 0.12,
    "DIESEL": 0.25,
    "RESID": 0.452,
}
BYPASS_YIELD_DELTAS = {
    "LPG": 0.0,
    "NAPHTHA": -0.010,
    "KERO": 0.0,
    "DIESEL": 0.008,
    "RESID": 0.002,
}
METER_FAULT_RESID_BIAS = 0.06

DEFAULT_O2_SETPOINT = 4.0
O2_LAG_TIME_CONSTANT_SECONDS = 10.0 * SECONDS_PER_MINUTE
HEAT_DUTY_GCAL_PER_TONNE_FEED = 0.19
FUEL_LHV_GCAL_PER_TONNE = 10.0
FUEL_PRICE_KRW_PER_TONNE = 650_000.0
CO2_EMISSION_FACTOR_T_PER_T_FUEL = 3.15

PUMP_DEFAULT_DEGRADATION_HOURS = 48.0
PUMP_FAILURE_VIBRATION = 7.1
PUMP_NOMINAL_DISCHARGE_PRESSURE = 15.0
PUMP_DISCHARGE_PRESSURE_LOSS_AT_FAILURE = 0.3
PUMP_TRIPPED_DISCHARGE_PRESSURE = 2.0

LAB_SAMPLE_INTERVAL_SIM_HOURS = 4.0
T95_BASE = 168.0
T95_NOISE_SIGMA = 0.4

GAS_LEAK_RISE_SIM_MINUTES = 5.0
GAS_LEAK_DECAY_SIM_MINUTES = 5.0
GAS_BASELINES = {"H2S": 0.2, "LEL": 0.3, "O2": 20.9}
FLAMMABLE_GAS_LFL_VOLUME_FRACTION = 0.05
PPM_TO_VOLUME_FRACTION = 1e-6


def pump_degradation_factor(progress: float) -> float:
    return 0.3 * progress + 0.7 * progress**3


def pump_vibration(progress: float) -> float:
    return 2.0 * (1.0 + 2.55 * pump_degradation_factor(progress))


def pump_bearing_temperature(progress: float) -> float:
    return 65.0 + 25.0 * pump_degradation_factor(progress)


def pump_motor_current(progress: float) -> float:
    return 120.0 + 8.0 * pump_degradation_factor(progress)


def pump_discharge_pressure(progress: float) -> float:
    return PUMP_NOMINAL_DISCHARGE_PRESSURE - PUMP_DISCHARGE_PRESSURE_LOSS_AT_FAILURE * pump_degradation_factor(progress)


def heater_efficiency(o2_percent: float) -> float:
    if o2_percent >= 2.0:
        return 92.0 - 1.7 * (o2_percent - 2.0)
    return 92.0 - 6.0 * (2.0 - o2_percent) ** 2


def heater_co_ppm(o2_percent: float) -> float:
    return 30.0 + 2000.0 * max(0.0, 1.8 - o2_percent) ** 2


def heater_flue_temperature(o2_percent: float) -> float:
    return 175.0 + 6.0 * (o2_percent - 2.0)


def heater_duty_gcal_per_hour(feed_tph: float) -> float:
    return feed_tph * HEAT_DUTY_GCAL_PER_TONNE_FEED


def heater_fuel_flow(feed_tph: float, o2_percent: float) -> float:
    efficiency_fraction = heater_efficiency(o2_percent) / 100.0
    return heater_duty_gcal_per_hour(feed_tph) / (FUEL_LHV_GCAL_PER_TONNE * efficiency_fraction)


def first_order_lag(current: float, target: float, dt_seconds: float, time_constant_seconds: float) -> float:
    return target + (current - target) * math.exp(-dt_seconds / time_constant_seconds)


def move_toward(current: float, target: float, max_step: float) -> float:
    if current < target:
        return min(target, current + max_step)
    return max(target, current - max_step)


def naphtha_t95(top_temp: float, naphtha_draw_temp: float, reflux_ratio: float, feed_tph: float) -> float:
    return (
        T95_BASE
        + 0.9 * (top_temp - NOMINAL_TOP_TEMP)
        + 0.6 * (naphtha_draw_temp - NOMINAL_NAPHTHA_DRAW_TEMP)
        - 4.0 * (reflux_ratio - NOMINAL_REFLUX_RATIO)
        + 0.02 * (feed_tph - NOMINAL_FEED_TPH)
    )


def product_yields(bypass_progress: float) -> dict[str, float]:
    return {
        product: BASE_YIELDS[product] + BYPASS_YIELD_DELTAS[product] * bypass_progress for product in BASE_YIELDS
    }


def gas_leak_shape(elapsed_minutes: float, duration_minutes: float) -> float:
    if elapsed_minutes < 0.0 or elapsed_minutes >= duration_minutes:
        return 0.0
    rise_minutes = min(GAS_LEAK_RISE_SIM_MINUTES, duration_minutes / 2.0)
    decay_minutes = min(GAS_LEAK_DECAY_SIM_MINUTES, duration_minutes - rise_minutes)
    decay_start_minutes = duration_minutes - decay_minutes
    if elapsed_minutes < rise_minutes:
        return elapsed_minutes / rise_minutes
    if elapsed_minutes < decay_start_minutes:
        return 1.0
    return (duration_minutes - elapsed_minutes) / decay_minutes


def oxygen_after_displacement(oxygen_percent: float, lel_excess_percent: float, h2s_excess_ppm: float) -> float:
    displaced_volume_fraction = (
        max(0.0, lel_excess_percent) / 100.0 * FLAMMABLE_GAS_LFL_VOLUME_FRACTION
        + max(0.0, h2s_excess_ppm) * PPM_TO_VOLUME_FRACTION
    )
    return oxygen_percent * (1.0 - displaced_volume_fraction)
