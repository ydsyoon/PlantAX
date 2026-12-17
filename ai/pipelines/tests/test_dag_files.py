import ast
import importlib.util
from pathlib import Path

import pytest

DAGS_FOLDER = Path(__file__).resolve().parents[1] / "dags"
DAG_FILES = sorted(DAGS_FOLDER.glob("plantax_*.py"))
EXPECTED_DAG_IDS = {"plantax_weekly_retrain", "plantax_daily_drift"}


def test_dag_files_compile_and_declare_ids():
    assert len(DAG_FILES) == 2
    declared = set()
    for path in DAG_FILES:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        compile(tree, str(path), "exec")
        for node in ast.walk(tree):
            if isinstance(node, ast.keyword) and node.arg == "dag_id" and isinstance(node.value, ast.Constant):
                declared.add(node.value.value)
    assert declared == EXPECTED_DAG_IDS


def test_helper_package_has_no_airflow_dependency():
    for path in (DAGS_FOLDER / "plantax_mlops").glob("*.py"):
        tree = ast.parse(path.read_text(encoding="utf-8"))
        imported = {alias.name for node in ast.walk(tree) if isinstance(node, ast.Import) for alias in node.names}
        imported |= {node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom) and node.module}
        assert not any(name.startswith("airflow") for name in imported), path.name


def test_no_comments_in_sources():
    for path in [*DAG_FILES, *(DAGS_FOLDER / "plantax_mlops").glob("*.py")]:
        for line in path.read_text(encoding="utf-8").splitlines():
            assert not line.lstrip().startswith("#"), path.name


@pytest.mark.skipif(importlib.util.find_spec("airflow") is None, reason="apache-airflow is not installed (runs inside the Airflow image)")
def test_dagbag_imports_without_errors():
    from airflow.dag_processing.dagbag import DagBag

    bag = DagBag(dag_folder=str(DAGS_FOLDER))
    assert bag.import_errors == {}
    assert EXPECTED_DAG_IDS <= set(bag.dag_ids)
    retrain = bag.dags["plantax_weekly_retrain"]
    assert {task.task_id for task in retrain.tasks} >= {"retrain_anomaly.train_candidate", "retrain_softsensor.compare_with_production", "retrain_energy.promote"}
    drift = bag.dags["plantax_daily_drift"]
    assert {"psi_anomaly", "psi_softsensor", "psi_energy", "drift_detected", "trigger_retrain"} <= {task.task_id for task in drift.tasks}
