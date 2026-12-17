import zlib
from datetime import UTC, datetime, timedelta

from airflow.sdk import Param, dag, get_current_context, task, task_group
from airflow.sdk.exceptions import AirflowSkipException

from plantax_mlops import tasks
from plantax_mlops.config import MODEL_SPECS


def _run_seed() -> int:
    context = get_current_context()
    explicit = context["params"].get("seed")
    if explicit is not None:
        return int(explicit)
    return zlib.crc32(context["run_id"].encode("utf-8")) % 100_000


def build_retrain_group(spec_key: str) -> None:
    @task_group(group_id=f"retrain_{spec_key}")
    def retrain() -> None:
        @task(task_id="train_candidate", execution_timeout=timedelta(minutes=30))
        def train_candidate() -> dict:
            return tasks.train_candidate(spec_key, _run_seed())

        @task(task_id="compare_with_production")
        def compare(candidate: dict) -> dict:
            return tasks.gate(spec_key, candidate)

        @task(task_id="promote")
        def promote(candidate: dict, decision: dict) -> dict:
            if not decision["promote"]:
                raise AirflowSkipException(decision["reason"])
            return tasks.promote(spec_key, candidate, decision, bool(get_current_context()["params"]["auto_promote"]))

        candidate = train_candidate()
        promote(candidate, compare(candidate))

    retrain()


@dag(
    dag_id="plantax_weekly_retrain",
    description="주간 재학습 → MLflow 등록 → 성능 게이트 → production 승격",
    schedule="0 18 * * 0",
    start_date=datetime(2026, 1, 1, tzinfo=UTC),
    catchup=False,
    max_active_runs=1,
    tags=["plantax", "mlops", "retrain"],
    default_args={"owner": "plantax-ai", "retries": 1, "retry_delay": timedelta(minutes=5)},
    params={
        "auto_promote": Param(True, type="boolean", description="false면 staging 별칭만 부여하고 사람 승인을 기다린다"),
        "seed": Param(None, type=["null", "integer"], description="학습 시드(미지정 시 run_id 기반)"),
    },
)
def plantax_weekly_retrain() -> None:
    for spec in MODEL_SPECS:
        build_retrain_group(spec.key)


plantax_weekly_retrain()
