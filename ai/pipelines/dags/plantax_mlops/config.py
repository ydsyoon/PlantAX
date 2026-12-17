import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class MetricConstraint:
    metric: str
    operator: str
    bound: float

    def satisfied(self, metrics: dict[str, float]) -> bool:
        value = metrics.get(self.metric)
        if value is None:
            return False
        if self.operator == ">=":
            return value >= self.bound
        if self.operator == "<=":
            return value <= self.bound
        raise ValueError(self.operator)

    def describe(self) -> str:
        return f"{self.metric} {self.operator} {self.bound}"


@dataclass(frozen=True)
class ModelSpec:
    key: str
    registered_model: str
    service_env: str
    default_service_url: str
    api_prefix: str
    gate_metric: str
    higher_is_better: bool
    min_improvement: float
    constraints: tuple[MetricConstraint, ...] = field(default_factory=tuple)

    @property
    def service_url(self) -> str:
        return os.environ.get(self.service_env, self.default_service_url).rstrip("/")

    @property
    def api_base(self) -> str:
        return f"{self.service_url}{self.api_prefix}"


MODEL_SPECS: tuple[ModelSpec, ...] = (
    ModelSpec(
        key="anomaly",
        registered_model="pump-anomaly",
        service_env="PLANTAX_ANOMALY_URL",
        default_service_url="http://ai-anomaly:8201",
        api_prefix="/api/ai/anomaly",
        gate_metric="rulMaeH",
        higher_is_better=False,
        min_improvement=0.01,
        constraints=(
            MetricConstraint("leadTimeH", ">=", 24.0),
            MetricConstraint("falseAlarmRate", "<=", 0.0),
            MetricConstraint("auc", ">=", 0.99),
        ),
    ),
    ModelSpec(
        key="softsensor",
        registered_model="softsensor-t95",
        service_env="PLANTAX_SOFTSENSOR_URL",
        default_service_url="http://ai-softsensor:8202",
        api_prefix="/api/ai/softsensor",
        gate_metric="mape",
        higher_is_better=False,
        min_improvement=0.005,
        constraints=(MetricConstraint("mape", "<=", 3.0), MetricConstraint("ciCoverage", ">=", 0.8)),
    ),
    ModelSpec(
        key="energy",
        registered_model="heater-eff",
        service_env="PLANTAX_ENERGY_URL",
        default_service_url="http://ai-energy:8203",
        api_prefix="/api/ai/energy",
        gate_metric="rmse",
        higher_is_better=False,
        min_improvement=0.001,
        constraints=(MetricConstraint("r2", ">=", 0.9),),
    ),
)

PRODUCTION_ALIAS = "production"
STAGING_ALIAS = "staging"
DRIFT_EXPERIMENT = "plantax-drift"
PSI_WARNING = 0.1
PSI_DRIFT = 0.25


def mlflow_tracking_uri() -> str:
    return os.environ.get("MLFLOW_TRACKING_URI", "http://mlflow:5000").rstrip("/")


def historian_url() -> str:
    return os.environ.get("HISTORIAN_URL", "http://historian-svc:8084").rstrip("/")


def spec_by_key(key: str) -> ModelSpec:
    for spec in MODEL_SPECS:
        if spec.key == key:
            return spec
    raise KeyError(key)
