import math
from bisect import bisect_right
from collections.abc import Sequence

from plantax_mlops.config import PSI_DRIFT, PSI_WARNING


def bin_proportions(values: Sequence[float], edges: Sequence[float]) -> list[float]:
    counts = [0] * (len(edges) + 1)
    finite = [value for value in values if value is not None and math.isfinite(value)]
    for value in finite:
        counts[bisect_right(edges, value)] += 1
    total = len(finite)
    return [count / total for count in counts] if total else []


def population_stability_index(expected: Sequence[float], values: Sequence[float], edges: Sequence[float], floor: float = 1e-4) -> float | None:
    actual = bin_proportions(values, edges)
    if not actual:
        return None
    total = 0.0
    for expected_share, actual_share in zip(expected, actual):
        expected_share = max(expected_share, floor)
        actual_share = max(actual_share, floor)
        total += (actual_share - expected_share) * math.log(actual_share / expected_share)
    return total


def classify_psi(value: float | None) -> str:
    if value is None:
        return "NO_DATA"
    if value >= PSI_DRIFT:
        return "DRIFT"
    if value >= PSI_WARNING:
        return "WARNING"
    return "STABLE"


def drift_report(reference: dict, series: dict[str, list], min_points: int = 30) -> dict:
    features = {}
    for tag, profile in reference.get("features", {}).items():
        points = series.get(tag) or []
        values = [float(point[1]) for point in points if isinstance(point, (list, tuple)) and len(point) >= 2 and point[1] is not None]
        psi = population_stability_index(profile["proportions"], values, profile["edges"]) if len(values) >= min_points else None
        features[tag] = {"psi": None if psi is None else round(psi, 4), "status": classify_psi(psi), "points": len(values)}
    scored = [item["psi"] for item in features.values() if item["psi"] is not None]
    max_psi = max(scored) if scored else None
    return {"features": features, "maxPsi": max_psi, "status": classify_psi(max_psi)}
