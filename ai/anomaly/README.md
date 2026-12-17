# ai-anomaly (:8201) — P-101 회전기기 이상탐지·RUL

LSTM-AutoEncoder(PyTorch 2.15, CPU) 재구성 오차와 Isolation Forest(scikit-learn 1.10)를 앙상블해 P-101 원유 이송 펌프의 이상점수(0–1), 태그별 기여도, 잔여수명(RUL, 시뮬레이션 시간)을 산출한다. 계약: [interface-spec §6.2, §8.1](../../docs/architecture/interface-spec.md).

## 동작
- 입력: Kafka `plant.tag.raw`(Sparkplug B JSON, DDATA는 변경분만 오므로 태그별 최신값 캐시로 보간). NBIRTH/NDEATH 무시, `historical:true` 재전송분은 점수 이력에는 반영하되 이벤트는 발행하지 않는다.
- 창: `P-101.VIB, BRG_TEMP, CURRENT, FLOW` 30샘플(기본 timeScale 60에서 30 sim min).
- 점수: `0.7 × (AE 오차 / 정상 p99) + 0.3 × (IF 점수 정규화)` → 로그 공간 보정 곡선(정상 p99.9 → 0.3, 열화 d=0.375 → 0.6, d=0.75 → 0.9).
- 심각도: score ≥ 0.6 WARNING, score ≥ 0.9 또는 RUL < 12h CRITICAL. 깜빡임 방지 데드밴드 0.05(ISA-18.2 경보 관리 관행).
- RUL: VIB → f(d) = 0.3d + 0.7d³ 역변환으로 열화 진행도 d를 구하고, 최근 24 sim h에 가중 선형 적합 후 d = 1(7.1 mm/s) 도달 시각을 외삽.
- 발행 `asset.anomaly`(키 = 설비 ID): 심각도 변화 시 즉시, 비정상 지속 중 실시간 30초마다, NORMAL 복귀 시 1건.
- Kafka가 없으면 지수 백오프로 재접속하며, 태그가 10초 이상 끊기면 `SIM_URL/api/sim/snapshot`을 1초마다 폴링해 단독 동작한다.
- 시작 시 `PLANTAX_MODEL_DIR/anomaly/active`에 모델이 없으면 합성 데이터로 학습(CPU 약 5초)하고 MLflow에 등록한다.

## API
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/ai/anomaly/status | 모델·버전·임계값·학습 지표 |
| GET | /api/ai/anomaly/scores/latest | 최신 점수 |
| GET | /api/ai/anomaly/scores?equipmentId=P-101&limit=300 | 점수 이력(시간순) |
| POST | /api/ai/anomaly/score | `{"equipmentId","window":[{"ts","simClockH","values"}]}` 즉석 채점 |
| POST | /api/ai/anomaly/train | `{"promote":true,"seed":null}` 재학습 + MLflow 등록(`pump-anomaly@N`) |
| POST | /api/ai/anomaly/promote | (추가) challenger → production 승격, Airflow 게이트용 |
| GET | /api/ai/anomaly/reference-profile | (추가) PSI 드리프트 기준 분포 |
| GET | /health, /metrics | 헬스, Prometheus |

## 실행
```bash
cd ai
py -3.14 -m venv common/.venv && common/.venv/Scripts/python -m pip install -e common -e anomaly pytest
common/.venv/Scripts/python -m plantax_anomaly          # :8201
cd anomaly && ../common/.venv/Scripts/python -m pytest -q
PLANTAX_KAFKA_TEST_BOOTSTRAP=localhost:39092 ../common/.venv/Scripts/python -m pytest tests/test_kafka_integration.py
docker build -f ai/anomaly/Dockerfile -t plantax/ai-anomaly ai   # 저장소 루트에서
```

환경 변수: `KAFKA_BOOTSTRAP`, `PLANTAX_KAFKA_ENABLED`, `SIM_URL`, `PLANTAX_SIM_FALLBACK`, `MLFLOW_TRACKING_URI`(미도달 시 `./mlruns/mlflow.db` SQLite로 폴백), `PLANTAX_MODEL_DIR`, `PLANTAX_TRAIN_ON_STARTUP`.
