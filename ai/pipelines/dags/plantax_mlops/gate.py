from dataclasses import asdict, dataclass

from plantax_mlops.config import ModelSpec


@dataclass(frozen=True)
class GateDecision:
    promote: bool
    reason: str
    candidate_value: float | None
    production_value: float | None
    failed_constraints: tuple[str, ...]

    def as_dict(self) -> dict:
        document = asdict(self)
        document["failed_constraints"] = list(self.failed_constraints)
        return document


def evaluate_gate(spec: ModelSpec, candidate_metrics: dict[str, float], production_metrics: dict[str, float] | None) -> GateDecision:
    failed = tuple(constraint.describe() for constraint in spec.constraints if not constraint.satisfied(candidate_metrics))
    candidate_value = candidate_metrics.get(spec.gate_metric)
    production_value = (production_metrics or {}).get(spec.gate_metric)
    if candidate_value is None:
        return GateDecision(False, f"candidate has no {spec.gate_metric}", None, production_value, failed)
    if failed:
        return GateDecision(False, "constraint violation: " + ", ".join(failed), candidate_value, production_value, failed)
    if production_value is None:
        return GateDecision(True, "no production model to compare against", candidate_value, None, failed)
    improvement = candidate_value - production_value if spec.higher_is_better else production_value - candidate_value
    if improvement >= spec.min_improvement:
        return GateDecision(True, f"{spec.gate_metric} improved by {improvement:.4f}", candidate_value, production_value, failed)
    return GateDecision(False, f"{spec.gate_metric} improvement {improvement:.4f} < {spec.min_improvement}", candidate_value, production_value, failed)
