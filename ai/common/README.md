# plantax-ai-common

ai-anomaly, ai-softsensor, ai-energy가 같이 쓰는 Python 3.14 라이브러리다. 패키지명은 `plantax_ai_common`이다.

| 모듈 | 내용 |
|---|---|
| `settings` | interface-spec §11 환경 변수(`KAFKA_BOOTSTRAP`, `SIM_URL`, `HISTORIAN_URL`, `MLFLOW_TRACKING_URI`)와 PlantAX 확장(`PLANTAX_KAFKA_ENABLED`, `PLANTAX_MODEL_DIR`, `PLANTAX_MLFLOW_LOCAL_DIR`, `PLANTAX_TRAIN_ON_STARTUP`, `PLANTAX_SIM_FALLBACK`) |
| `sparkplug` | Sparkplug B JSON 파서와 태그별 최신값 캐시. NBIRTH/NDEATH와 BAD 품질은 무시하고, `historical` 재전송분이 더 새로운 값을 덮어쓰지 않게 한다 |
| `kafka_io` | aiokafka 소비 루프와 JSON 생산자. 지수 백오프로 재접속하고, Kafka가 없어도 서비스는 계속 돈다(전송 실패 건수만 집계) |
| `runtime` | 소비자·생산자·process-sim 스냅샷 폴백을 묶은 수명주기 관리 |
| `mlflow_registry` | 실행 기록, 모델 등록, 별칭 지정. `MLFLOW_TRACKING_URI`에 닿지 않으면 `./mlruns/mlflow.db`(SQLite)로 폴백한다. MLflow 3.x에서 파일 저장소는 유지보수 모드라 SQLite를 쓴다 |
| `model_store` | active/candidate 모델 디렉터리와 MLflow 장애 시 로컬 버전 번호 |
| `synthetic` | §2.1 물리식(펌프 열화 f(d), 가열로 효율·CO·배가스, T95)에 노이즈를 더한 합성 데이터와 Sparkplug 페이로드 생성기 |
| `drift` | 기준 분포(분위 구간)와 PSI 계산 |
| `web` | `/health`, `/metrics`(prometheus-client), §0 오류 형식(`{"code","message","details"}`) |

```bash
cd ai/common && .venv/Scripts/python -m pytest -q
```
