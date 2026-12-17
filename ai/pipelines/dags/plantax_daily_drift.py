from datetime import UTC, datetime, timedelta

from airflow.providers.standard.operators.trigger_dagrun import TriggerDagRunOperator
from airflow.sdk import Param, dag, get_current_context, task

from plantax_mlops import tasks
from plantax_mlops.config import MODEL_SPECS


def build_psi_task(spec_key: str):
    @task(task_id=f"psi_{spec_key}")
    def psi() -> dict:
        context = get_current_context()
        return tasks.drift_check(spec_key, float(context["params"]["window_hours"]), f"{spec_key}-{context['run_id']}")

    return psi()


@dag(
    dag_id="plantax_daily_drift",
    description="일일 데이터 드리프트(PSI) 점검 → MLflow 기록 → 드리프트 시 재학습 트리거",
    schedule="@daily",
    start_date=datetime(2026, 1, 1, tzinfo=UTC),
    catchup=False,
    max_active_runs=1,
    tags=["plantax", "mlops", "drift"],
    default_args={"owner": "plantax-ai", "retries": 1, "retry_delay": timedelta(minutes=5)},
    params={
        "window_hours": Param(24, type="number", minimum=1, maximum=168, description="최근 데이터 구간(시간)"),
        "trigger_retrain": Param(True, type="boolean", description="DRIFT 판정 시 주간 재학습 DAG 즉시 실행"),
    },
)
def plantax_daily_drift() -> None:
    reports = [build_psi_task(spec.key) for spec in MODEL_SPECS]

    @task.short_circuit(task_id="drift_detected")
    def drift_detected(results: list[dict]) -> bool:
        drifted = [result["model"] for result in results if result.get("status") == "DRIFT"]
        return bool(drifted) and bool(get_current_context()["params"]["trigger_retrain"])

    trigger = TriggerDagRunOperator(
        task_id="trigger_retrain",
        trigger_dag_id="plantax_weekly_retrain",
        conf={"reason": "psi-drift"},
        wait_for_completion=False,
    )
    drift_detected(reports) >> trigger


plantax_daily_drift()
