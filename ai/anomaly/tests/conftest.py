import pytest

from plantax_ai_common.mlflow_registry import ModelRegistry
from plantax_ai_common.settings import Settings
from plantax_anomaly.service import AnomalyService
from plantax_anomaly.training import TrainingConfig, train_pump_model


@pytest.fixture(scope="session")
def trained():
    return train_pump_model(TrainingConfig())


@pytest.fixture
def settings(tmp_path):
    return Settings(
        kafka_enabled=False,
        sim_fallback_enabled=False,
        train_on_startup=False,
        model_dir=tmp_path / "models",
        mlflow_tracking_uri="sqlite:///" + (tmp_path / "mlflow.db").as_posix(),
        mlflow_local_dir=tmp_path / "mlruns",
    )


@pytest.fixture
def service(settings, trained, tmp_path):
    registry = ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir)
    instance = AnomalyService(settings, registry=registry, training_config=TrainingConfig(normal_runs=3, epochs=3, isolation_trees=50))
    instance.install_model(trained, 1)
    return instance


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


@pytest.fixture
def clock():
    return FakeClock()
