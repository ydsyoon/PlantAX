import pytest

from plantax_ai_common.mlflow_registry import ModelRegistry
from plantax_ai_common.settings import Settings
from plantax_softsensor.service import SoftSensorService
from plantax_softsensor.training import train_softsensor


@pytest.fixture(scope="session")
def trained():
    return train_softsensor()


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
def service(settings, trained):
    instance = SoftSensorService(settings, registry=ModelRegistry(settings.mlflow_tracking_uri, settings.mlflow_local_dir))
    instance.install_model(trained, 2)
    return instance
