# 03. 운영 Runbook

> 대상: 고객 IT 운영(1선)·수행사 운영지원(2선). 환경: 단일 PC Docker Compose(시연·파일럿 준비) 및 k3s/k3d Helm. 포트·엔드포인트는 [interface-spec §1](../architecture/interface-spec.md), 버전은 [versions.md](../architecture/versions.md) 기준. 명령은 저장소 루트에서 PowerShell 기준.

```powershell
$C = "infra/compose/compose.yaml"   # 이하 docker compose -f $C ...
```

## 1. 구성 요약

| 프로필 | 서비스 | 메모리(예상) | 비고 |
|---|---|---|---|
| `core` | process-sim, plant-sim-opcua, edge-collector, hivemq, hivemq-edge, kafka(+kafka-init), schema-registry(+schema-init), connect(+connect-init), oracle, timescale, keycloak, api-gateway, historian/production/asset/she/batch-svc, console-web, twin-web, she-mobile | 약 8 GB | 항상 먼저 기동 |
| `ai` | ai-anomaly/softsensor/energy/rag/vision, ollama(+ollama-init), mlflow, airflow | +4 GB 이상 | ollama-init이 `qwen3:1.7b`, `nomic-embed-text` 다운로드 |
| `workflow` | camunda(+camunda-data-init) | +1.5~3 GB | she-svc `PLANTAX_CAMUNDA_ENABLED=true` 필요 |
| `scada` | ignition, node-red | +1.5 GB | Ignition 트라이얼 2시간 리셋 |
| `ops` | otel-collector, prometheus, loki, tempo, grafana | +1.5 GB | 서비스에 `OTEL_EXPORTER_OTLP_ENDPOINT` 설정 후 재생성 |

## 2. 기동·정지

### 2.1 Docker Compose

| 작업 | 명령 |
|---|---|
| core 기동(최초 빌드 포함) | `docker compose -f $C --profile core up -d --build` |
| core + ai | `docker compose -f $C --profile core --profile ai up -d` |
| Camunda 사용 | `$env:PLANTAX_CAMUNDA_ENABLED="true"; docker compose -f $C --profile core --profile workflow up -d camunda she-svc` |
| SCADA | `docker compose -f $C --profile scada up -d` → `http://localhost:8088` 트라이얼 상태 확인 |
| 관측성 | `$env:OTEL_EXPORTER_OTLP_ENDPOINT="http://otel-collector:4317"; docker compose -f $C --profile core --profile ops up -d` (Java·Python 서비스 재생성됨) |
| 상태 | `docker compose -f $C --profile core --profile ai --profile workflow --profile scada --profile ops ps` |
| 특정 프로필 정지 | `docker compose -f $C --profile ai stop` |
| 전체 정지(데이터 보존) | `docker compose -f $C --profile core --profile ai --profile workflow --profile scada --profile ops down` |
| 시뮬레이터 초기화 | `curl.exe -X POST http://localhost:8100/api/sim/reset` |

- 기동 순서는 `depends_on`으로 보장된다: kafka(healthy) → kafka-init(완료) → connect(healthy) → connect-init(커넥터 등록), oracle(healthy) → 도메인 서비스. Oracle 최초 기동은 수 분 소요(`start_period` 60s, 재시도 60회).
- **볼륨 삭제(`down -v`)는 Oracle·Timescale·MLflow·엣지 버퍼 데이터를 영구 삭제**한다. 운영 책임자 승인 후 백업(§5) 확인 뒤에만 수행.

### 2.2 Kubernetes (Helm / Argo CD)

| 작업 | 명령 |
|---|---|
| 로컬 클러스터 | `k3d cluster create plantax --agents 1 -p "80:80@loadbalancer"` |
| 차트 검증 | `helm lint infra/helm/plantax; helm template plantax infra/helm/plantax > $null` |
| 설치·업그레이드 | `helm upgrade --install plantax infra/helm/plantax -n plantax --create-namespace` |
| GitOps | `kubectl apply -n argocd -f infra/argocd/plantax-app.yaml` (repoURL의 `OWNER` 치환 후) |
| 롤백 | `helm rollback plantax <REVISION> -n plantax` / Argo CD에서 이전 Sync 이력으로 Rollback |
| 상태 | `kubectl get pods -n plantax -o wide`, `kubectl describe pod <pod> -n plantax` |

- 현재 차트(`values.yaml`)에는 kafka·schema-registry·connect·hivemq-edge·ollama·mlflow·camunda 워크로드가 없다 → 클러스터 배포 전 별도 차트(Confluent for Kubernetes 등)로 선행 설치하거나 compose 인프라에 연결해야 한다.
- 호스트: `console.plantax.local`, `twin.plantax.local`, `mobile.plantax.local`, `api.plantax.local`, `keycloak.plantax.local`(hosts 파일 등록).

## 3. 헬스 체크

### 3.1 서비스별 점검

| 서비스 | 호스트 포트 | 점검 | 정상 |
|---|---|---|---|
| process-sim | 8100 | `GET :8100/health`, `GET :8100/api/sim/state` | `UP`, `timeScale`·`simClockH` 증가 |
| plant-sim-opcua | 4840 / 8111 | `GET :8111/health` | `UP` (UaExpert로 `opc.tcp://localhost:4840/plantax` 브라우즈 가능) |
| edge-collector | 8110 | `GET :8110/health` | `mqttConnected:true`, `opcuaConnected:true`, `buffered:0` |
| hivemq | 1883 / 8880 | Control Center `http://localhost:8880` | 클라이언트 `edge-01`·커넥터 접속, 커넥션 < 20(한도 25) |
| hivemq-edge | 1884 / 8890 | UI `http://localhost:8890` | Modbus 어댑터 Connected, 브리지 Connected |
| kafka | 29092 | `docker compose -f $C exec kafka kafka-topics --bootstrap-server localhost:9092 --list` | 토픽 8개 |
| schema-registry | 8881 | `GET :8881/subjects` | `{topic}-value` 8개 |
| connect | 8883 | `GET :8883/connectors?expand=status` | `mqtt-tags`·`mqtt-gas`·`mqtt-ppe` connector·task 모두 `RUNNING` |
| oracle | 1521 | `docker compose -f $C exec oracle healthcheck.sh` | exit 0 |
| timescale | 5432 | `docker compose -f $C exec timescale pg_isready -U plantax -d historian` | accepting connections |
| keycloak | 8180 | `GET :8180/realms/plantax/.well-known/openid-configuration` | 200, issuer `http://localhost:8180/realms/plantax` |
| api-gateway | 8080 | `GET :8080/actuator/health` | `UP` |
| production / asset / she / historian / batch-svc | 8081 / 8082 / 8083 / 8084 / 8085 | `GET :<port>/actuator/health` | `UP`(db·kafka 구성요소 포함) |
| ai-anomaly / softsensor / energy / rag / vision | 8201 / 8202 / 8203 / 8204 / 8205 | `GET :<port>/health`, `GET :<port>/api/ai/<name>/status` | `UP`, 모델 버전 표시 |
| ollama | 11434 | `GET :11434/api/tags` | `qwen3:1.7b`, `nomic-embed-text` |
| mlflow | 5000 | `GET :5000/health` | `OK` |
| airflow | 8280 | `GET :8280/api/v2/monitor/health` | scheduler healthy |
| camunda | 8090 / 26500 / 9600 | `GET :9600/actuator/health/status` | 200 |
| ignition | 8088 | `GET :8088/StatusPing` | `RUNNING`, 트라이얼 잔여 시간 확인 |
| console / twin / mobile | 3000 / 3001 / 3002 | `GET /config.js` | `window.__PLANTAX_CONFIG__` |
| prometheus / grafana / loki / tempo | 9090 / 3300 / 3100 / 3200 | `/-/ready`, `/api/health`, `/ready`, `/ready` | 200 |

### 3.2 일일 점검(09:00, 10분)

1. Grafana `plantax-slo` 대시보드: 지난 24시간 알람·오류 예산 소진율(ops/02 §3).
2. `:8110/health` `buffered` = 0, `:8883/connectors?expand=status` 3개 RUNNING.
3. 데이터 연속성: `GET :8084/api/historian/stats?from=<24h 전>&to=<now>` → `gapsOver5s`가 평시 기준선 이내.
4. Oracle 사용량 9 GB 미만(R-05), HiveMQ 커넥션 < 20(R-04), Ignition 트라이얼(시연일).
5. 이상 시 §4 플레이북, 결과는 운영일지에 기록.

```powershell
$now = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); $from = $now - 86400000
curl.exe "http://localhost:8084/api/historian/stats?from=$from&to=$now"
```

## 4. 장애 대응 플레이북

공통 절차: **탐지 → 등급 판정(ops/02 §4) → 안전 영향 확인 → 우회·복구 → 검증 → 기록(장애 대장, Sev1·2는 Postmortem)**. 시스템 장애 시 안전 업무는 현장 절차(종이 PTW·휴대용 가스측정기·DCS/F&G 경보)로 즉시 전환한다.

### 4.1 Kafka 브로커 중단

| 단계 | 내용 |
|---|---|
| 탐지 | Kafka는 Prometheus 수집 대상이 아님 → 증상으로 탐지: `/api/historian/tags/latest`의 `ts` 정체, Connect 태스크 FAILED/재시도 로그, 도메인 서비스 Kafka health DOWN, `docker compose ps kafka` |
| 영향 | 신규 태그·가스·PPE 이벤트의 IT 적재·AI 추론·실시간 콘솔 갱신 중단. **OT 측(Ignition HMI, 엣지 → HiveMQ 발행)은 정상** |
| 버퍼링 동작 | ① 엣지 Store&Forward는 **MQTT 브로커 단절 시에만** 동작하므로 Kafka 단독 장애에서는 `buffered`가 증가하지 않는 것이 정상. ② 이 구간 데이터는 MQTT Source Connector의 지속 세션(`mqtt.clean.session.enabled=false`, QoS 1)으로 **HiveMQ 세션 큐**에 적재된다. ③ HiveMQ 클라이언트별 큐 한도를 넘으면 유실 가능(R-13) → 장시간 장애가 예상되면 즉시 2선 에스컬레이션 |
| 복구 | 1) `docker compose -f $C logs --tail 200 kafka`로 원인 확인(디스크·OOM) 2) `docker compose -f $C start kafka` → `ps`에서 healthy 대기 3) `GET :8883/connectors?expand=status` 4) FAILED 시 `curl.exe -X POST "http://localhost:8883/connectors/mqtt-tags/restart?includeTasks=true&onlyFailed=true"` (mqtt-gas, mqtt-ppe 동일) |
| 검증 | 1) 소비 지연 해소: `docker compose -f $C exec kafka kafka-consumer-groups --bootstrap-server localhost:9092 --describe --all-groups` LAG → 0 2) `GET :8084/api/historian/stats?from=<장애 시작−5분>&to=<복구+5분>` → `gapsOver5s`가 평시 기준선과 같으면 무손실 3) 콘솔 UI-01 실시간 갱신 재개 |
| 엣지 S&F 경로 검증이 필요할 때 | §4.2(HiveMQ 중단)로 수행 — `buffered` 증가 → 재연결 후 0으로 감소, 재전송분 `historical:true` |

### 4.2 MQTT 브로커(HiveMQ) 중단

| 단계 | 내용 |
|---|---|
| 탐지 | `EdgeMqttDisconnected`(30초, critical), 이후 `EdgeBufferGrowing`(> 10,000, 2분) |
| 영향 | OT → IT 데이터 전면 중단. **가스감지기 경로(HiveMQ Edge → HiveMQ)도 중단되어 시스템 가스 경보 불가 → Sev1**. 현장 F&G 경보·휴대용 측정기 기준으로 운영, 진행 중 HOT 작업 PTW는 안전관리자 판단으로 일시 중지 |
| 복구 | 1) `docker compose -f $C logs --tail 200 hivemq` 2) `docker compose -f $C restart hivemq` 3) 커넥션 수 확인(평가 모드 25 한도 초과로 접속 거부되는지 — Control Center) |
| 검증 | `:8110/health` `mqttConnected:true`, `buffered` 감소 → 0, Connect 3개 RUNNING, HiveMQ Edge 브리지 Connected, `gapsOver5s` 기준선 비교, UI-06 가스 감지기 값 갱신 |

### 4.3 Oracle 중단·용량 초과

| 단계 | 내용 |
|---|---|
| 탐지 | `ApiErrorRateHigh`(5xx > 1%), 도메인 서비스 `/actuator/health` db DOWN, 로그 `SQLRecoverableException`/풀 타임아웃. 용량 초과 시 Free 에디션 한도 오류(12 GB) |
| 영향 | 생산·설비·SHE·배치 API, ai-rag 벡터 검색 실패. PTW 신규 처리 불가 → 종이 절차 전환 |
| 복구 | 1) `docker compose -f $C logs --tail 200 oracle` 2) `docker compose -f $C restart oracle` → healthy 대기(수 분) 3) 서비스는 커넥션 풀이 자동 재연결, 미회복 시 해당 서비스 재시작 4) 용량 초과면 `retentionJob` 실행(`POST :8085/api/batch/jobs/retentionJob/run`), 감사 이력 보존기간 단축 CR |
| 검증 | 각 서비스 health UP, `GET :8082/api/asset/work-orders`·`:8083/api/she/permits` 200, 장애 중 발생한 `asset.anomaly`에 대해 PDM WO가 생성되었는지 UI-04 확인(미생성 시 수동 생성), 종이 PTW 사후 전산 등록 |

### 4.4 이상탐지 오경보

| 단계 | 내용 |
|---|---|
| 탐지 | 정비원 피드백, 동일 설비 WARNING 반복, 오경보 > 1건/주(R-10) |
| 판정 | 1) UI-03 기여 태그·트렌드 확인 2) `GET :8100/api/sim/state`로 열화 시나리오 실제 활성 여부(시연 환경) 3) `GET :8201/api/ai/anomaly/status` 모델 버전·임계값 4) 센서 품질(`quality`) 이상 여부 |
| 조치 | 1) 자동 생성 WO는 `transition` `REJECT`(comment "오경보: 사유")로 종결 — 삭제 금지(학습 레이블) 2) 모델 문제면 §4.8 롤백 3) 임계값·학습 데이터 조정은 재학습 후 MLflow 비교(승격 승인 필요) |
| 검증 | 24시간 정상 구간 WARNING 0건 |

### 4.5 가스 경보 에스컬레이션

| 단계 | 내용 |
|---|---|
| 기준 | H2S 1차 10 / 2차 15 ppm, LEL 1차 10 / 2차 25 %, O2 1차 < 19.5 또는 > 23.5 / 2차 < 18.0 (`she.gas.alarm`, state RAISED → ESCALATED → CLEARED) |
| 1차(FIRST) | 운전원: UI-06에서 감지기 위치 확인·ack(`/api/she/gas/alarms/{id}/ack`) → 현장 확인 지시(휴대용 측정기). 안전관리자 통보. 해당 구역 PTW 신규 승인 보류 |
| 2차(SECOND) | 안전관리자: 구역 내 IN_PROGRESS 허가 작업 즉시 중지 지시, 대피·비상대응 절차 발령(사내 비상조치계획). 허가권자: 해당 설비 허가 `cancel` 또는 재가스측정 전 재개 금지 |
| 시스템 확인 | 값 고착·급변이면 센서/Modbus 이상 의심: HiveMQ Edge UI 어댑터 상태, `GET :8100/api/sim/snapshot`의 `GD-*` 값 비교 |
| 해제 | CLEARED 이후 재가스측정 PASS 확인 후 작업 재개, 아차사고 보고(`/api/she/incidents`) |

> PlantAX 가스 경보는 보조 수단이며, 법정 F&G 시스템·현장 경보를 대체하지 않는다.

### 4.6 LLM 미가용

| 단계 | 내용 |
|---|---|
| 탐지 | UI-09 답변의 `model:"extractive"`, 위험성평가 `model:"template"`, `GET :8204/api/ai/rag/status`, `GET :11434/api/tags` 실패 |
| 영향 | 생성형 답변 품질 저하. **PTW 업무는 지속**(추출형·템플릿 폴백, 안전관리자 확정 절차 동일) |
| 복구 | 1) `docker compose -f $C restart ollama` 2) 모델 누락 시 `docker compose -f $C --profile ai up ollama-init` 3) 메모리 부족이면 다른 프로필(workflow·scada) 일시 정지 4) 임베딩이 해시 폴백(384차원)으로 색인되었다면 복구 후 `POST :8204/api/ai/rag/ingest`로 재색인 |
| 금지 | `LLM_PROVIDER=github` 전환은 W06-D3 정책상 고객 데이터에 사용 금지(합성 데이터 평가만) |
| 검증 | `/api/ai/rag/ask` 응답 `model:"qwen3:1.7b"`, `grounded:true`, 출처 포함 |

### 4.7 인증서·키 교체

| 대상 | 주기 | 절차 |
|---|---|---|
| Keycloak 렐름 서명키 | 연 1회 또는 유출 의심 시 | 1) 새 RS256 키 프로바이더를 더 높은 우선순위로 추가 2) 기존 키는 passive로 두어 발급 토큰 만료(액세스 토큰 수명)까지 검증 유지 3) 게이트웨이 JWK 캐시 갱신 확인(재시작 불필요가 원칙, 실패 시 api-gateway 재시작) 4) 기존 키 disabled → 삭제 |
| OPC UA 애플리케이션 인증서 | 만료 30일 전 | 운영 모드(ADR-0011 #1): 새 인증서 발급 → 상대측 trusted 저장소 등록(OT보안 승인) → 서비스 재시작 → UaExpert로 보안 연결 확인 → 구 인증서 제거 |
| MQTT TLS 인증서(운영) | 만료 30일 전 | HiveMQ 키스토어 교체 → 롤링 재시작, edge-collector·Connect·ai-vision 트러스트스토어 갱신 |
| DB·서비스 비밀번호 | 분기 1회 | Oracle `ALTER USER <SCHEMA> IDENTIFIED BY ...`, Timescale `ALTER ROLE` → 비밀값 저장소 갱신 → 서비스 재생성 → health 확인 |
| 외부 토큰(GITHUB_TOKEN) | 90일 | 재발급 후 환경변수 갱신, 미사용 시 폐기 |

### 4.8 AI 모델 롤백(MLflow)

현재 구현: 각 AI 서비스는 `active`/`candidate` 2개 슬롯을 가지며, `POST /api/ai/<svc>/promote`가 후보를 활성화하고 MLflow 등록 모델에 별칭 `production`을 지정한다(후보는 `challenger`).

| 단계 | 내용 |
|---|---|
| 트리거 | 승격 후 오경보 증가, MAPE > 3% 지속, PSI > 0.2, 현업 이의 |
| 1. 확인 | MLflow UI `http://localhost:5000` → 등록 모델(예: `pump-anomaly`) 버전별 지표 비교, `GET /api/ai/anomaly/status` 현재 버전 |
| 2. 레지스트리 롤백 | MLflow에서 별칭 `production`을 직전 정상 버전으로 재지정(기록 기준 회복) |
| 3. 서비스 롤백 | 직전 버전의 학습 파라미터(seed)로 `POST /api/ai/<svc>/train {"promote": false, "seed": <seed>}` → 후보 지표가 직전 버전과 일치하는지 확인 → `POST /api/ai/<svc>/promote {"version": <n>}` |
| 4. 검증 | `/status` 버전, 30분 관찰(오경보·MAPE), UI-11 모델 이력에 롤백 사유 기록 |
| 개선 과제 | 임의 과거 버전을 MLflow에서 직접 로드하는 API가 없어 재학습이 필요 → 운영 전환 과제로 등록(모델 아티팩트 로드 기반 롤백) |

## 5. 백업·복구 절차

| 대상 | 백업 | 복구 |
|---|---|---|
| Oracle | `docker compose -f $C exec oracle expdp system/<pw>@FREEPDB1 schemas=PRODUCTION,ASSET,SHE,BATCH,RAG directory=DATA_PUMP_DIR dumpfile=plantax_%U.dmp` → 파일 반출 | `impdp ... remap`(대상 스키마 drop 후) |
| TimescaleDB | `docker compose -f $C exec timescale pg_dump -U plantax -Fc historian > historian.dump` | `pg_restore -U plantax -d historian --clean historian.dump` (Timescale `timescaledb_pre_restore()`/`post_restore()` 호출) |
| MLflow | `mlflow-data` 볼륨 tar 백업 | 볼륨 복원 후 mlflow 재시작 |
| 설정 | git(렐름·Ignition·BPMN·compose·helm) | git checkout |

## 6. 에스컬레이션

| 단계 | 대상 | 조건 |
|---|---|---|
| 1선 | 고객 IT 운영 당직 | 모든 알람 최초 대응, 본 Runbook 수행 |
| 2선 | 수행사 운영지원(아키텍트·AI 엔지니어) | 15분 내 미해결 Sev1, 데이터 유실 의심, 모델 이슈 |
| 안전 | 고객 안전관리자 | 가스 경보, PTW 기능 장애 |
| 의사결정 | 고객 PM / IT 운영 책임자 | 배포 동결, 장시간 정지, 외부 공지 |
