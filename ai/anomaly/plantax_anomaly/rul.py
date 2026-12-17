import numpy as np

from plantax_ai_common.synthetic import PUMP_BASE_VIB, PUMP_FAILURE_VIB, PUMP_VIB_GAIN, inverse_degradation_curve

MIN_TREND_PROGRESS = 0.12
MIN_POINTS = 12
MIN_SPAN_HOURS = 0.5
LOOKBACK_HOURS = 24.0


def progress_from_vibration(vibration: np.ndarray, baseline: float = PUMP_BASE_VIB) -> np.ndarray:
    curve = (np.asarray(vibration, dtype=float) / baseline - 1.0) / PUMP_VIB_GAIN
    return np.asarray(inverse_degradation_curve(np.clip(curve, 0.0, 1.0)))


def estimate_rul_hours(sim_hours: np.ndarray, vibration: np.ndarray, lookback_hours: float = LOOKBACK_HOURS) -> float | None:
    sim_hours = np.asarray(sim_hours, dtype=float)
    vibration = np.asarray(vibration, dtype=float)
    if len(sim_hours) == 0:
        return None
    now = float(sim_hours[-1])
    recent_vibration = float(np.median(vibration[-min(len(vibration), 10) :]))
    if recent_vibration >= PUMP_FAILURE_VIB - 0.05:
        return 0.0
    mask = sim_hours >= now - lookback_hours
    hours = sim_hours[mask]
    progress = progress_from_vibration(vibration[mask])
    if len(hours) < MIN_POINTS or hours[-1] - hours[0] < MIN_SPAN_HOURS:
        return None
    recent_progress = float(np.median(progress[-min(len(progress), 10) :]))
    if recent_progress < MIN_TREND_PROGRESS:
        return None
    usable = progress > 0.02
    if usable.sum() < MIN_POINTS:
        return None
    weights = np.clip(progress[usable], 0.05, 1.0)
    slope, intercept = np.polyfit(hours[usable], progress[usable], 1, w=weights)
    if slope <= 1e-6:
        return None
    failure_hour = (1.0 - intercept) / slope
    return float(max(0.0, failure_hour - now))
