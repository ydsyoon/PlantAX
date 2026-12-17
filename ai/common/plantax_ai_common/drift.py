from collections.abc import Mapping, Sequence

import numpy as np


def reference_profile(columns: Mapping[str, np.ndarray], tags: Sequence[str], bins: int = 10) -> dict:
    features = {}
    for tag in tags:
        values = np.asarray(columns[tag], dtype=float)
        values = values[np.isfinite(values)]
        if len(values) == 0:
            continue
        edges = np.unique(np.quantile(values, np.linspace(0.0, 1.0, bins + 1)[1:-1]))
        counts = np.histogram(values, bins=np.concatenate([[-np.inf], edges, [np.inf]]))[0]
        features[tag] = {
            "edges": [round(float(edge), 6) for edge in edges],
            "proportions": [round(float(count) / len(values), 6) for count in counts],
            "mean": round(float(values.mean()), 6),
            "std": round(float(values.std()), 6),
            "count": int(len(values)),
        }
    return {"bins": bins, "features": features}


def population_stability_index(expected_proportions: Sequence[float], actual_values: np.ndarray, edges: Sequence[float], floor: float = 1e-4) -> float:
    actual_values = np.asarray(actual_values, dtype=float)
    actual_values = actual_values[np.isfinite(actual_values)]
    if len(actual_values) == 0:
        return float("nan")
    counts = np.histogram(actual_values, bins=np.concatenate([[-np.inf], np.asarray(edges, dtype=float), [np.inf]]))[0]
    actual = np.maximum(counts / len(actual_values), floor)
    expected = np.maximum(np.asarray(expected_proportions, dtype=float), floor)
    return float(np.sum((actual - expected) * np.log(actual / expected)))
