# ai/pipelines — Airflow 3.4 MLOps DAG

`apache/airflow:3.4.1-python3.14` 공식 이미지를 기반으로 `airflow standalone`을 실행한다. 포트는 8080이고, compose에서 호스트 8280으로 연결한다. DAG 보조 패키지 `plantax_mlops`는 Airflow에 의존하지 않으며 표준 라이브러리와 httpx만 쓴다.

## DAG
| DAG | 스케줄 | 흐름 |
|---|---|---|
| `plantax_weekly_retrain` | 매주 월 03:00 KST (`0 18 * * 0` UTC) | 모델별 TaskGroup: `train_candidate`(서비스 `POST /train {"promote":false,"seed"}` → MLflow 등록, challenger 별칭) → `compare_with_production`(MLflow `production` 별칭 run 지표와 비교, MLflow를 쓸 수 없으면 서비스 `/status` 지표) → `promote`(게이트 통과 시 MLflow `production` 별칭 + 서비스 `POST /promote`, 실패 시 skip) |
| `plantax_daily_drift` | 매일 | 모델별 `psi_*`(서비스 `/reference-profile` 기준 분포 vs historian 최근 24h 1분 데이터 → 태그별 PSI → MLflow `plantax-drift` 실험 기록) → `drift_detected`(PSI ≥ 0.25가 하나라도 있으면) → `trigger_retrain` |

게이트 규칙(`plantax_mlops/config.py`):

| 모델 | 비교 지표 | 필수 제약 |
|---|---|---|
| pump-anomaly | rulMaeH ↓ (최소 개선 0.01) | leadTimeH ≥ 24, falseAlarmRate ≤ 0, auc ≥ 0.99 |
| softsensor-t95 | mape ↓ (0.005) | mape ≤ 3, ciCoverage ≥ 0.8 |
| heater-eff | rmse ↓ (0.001) | r2 ≥ 0.9 |

- PSI 판정: < 0.1 STABLE, 0.1–0.25 WARNING, ≥ 0.25 DRIFT. 기준 분포는 각 모델이 학습 때 저장한 공칭 운전 분포(10분위 구간)다.
- 파라미터 `auto_promote=false`로 실행하면 `staging` 별칭만 달고 사람의 승인을 기다린다(설계서 4.4의 수동 승인 단계).

## 환경 변수
`MLFLOW_TRACKING_URI`(기본 http://mlflow:5000), `HISTORIAN_URL`, `PLANTAX_ANOMALY_URL`, `PLANTAX_SOFTSENSOR_URL`, `PLANTAX_ENERGY_URL`. 로컬 개발용으로 `AIRFLOW__CORE__SIMPLE_AUTH_MANAGER_ALL_ADMINS=True`를 켜 두었다(로그인 없음, 운영에서는 끌 것).

## 테스트
```bash
cd ai/pipelines && ../common/.venv/Scripts/python -m pytest -q      # 로컬: DagBag 테스트는 skip
docker build -f ai/pipelines/Dockerfile -t plantax/airflow ai          # 저장소 루트에서
docker run --rm -v "$PWD/ai/pipelines:/opt/pipelines:ro" --entrypoint bash plantax/airflow \
  -c "pip install -q pytest==9.2.0 && cd /tmp && python -m pytest -q /opt/pipelines/tests"   # DagBag 포함 12개
```
