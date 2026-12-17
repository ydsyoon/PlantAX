# PlantAX 인터페이스 명세 (구속력 있는 계약)

> 이 문서는 모든 컴포넌트(Java·C#·Python·TypeScript)가 따라야 하는 단일 계약이다. 설계서([DESIGN.md](../DESIGN.md))와 충돌하면 이 문서가 구현 기준이다. 변경 시 ADR을 남긴다.

## 0. 공통 규칙

- 시간: 모든 타임스탬프는 UTC epoch milliseconds(`long`) 또는 ISO-8601(`2026-12-01T09:00:00Z`). JSON 필드 `ts`는 epoch ms.
- 시뮬레이션 시각: `simClockH`(double, 시뮬레이션 시작 후 경과 시간 h), `simTimeMs`(long, 시뮬레이션 경과 ms).
- JSON 필드명: camelCase. 열거형: UPPER_SNAKE_CASE.
- 문자셋 UTF-8. 금액 단위 KRW, 질량 t, 유량 t/h, 온도 °C, 압력 kg/cm²g.
- 오류 응답(모든 REST): `{"code":"GAS_TEST_REQUIRED","message":"...","details":{...}}` + 적절한 HTTP 상태(400/404/409/422/500).
- 헬스: Java `/actuator/health`, `/actuator/prometheus`. Python·C# `GET /health` → `{"status":"UP"}`, `GET /metrics`(Prometheus).
- 코드 주석은 작성하지 않는다(사용자 규칙).

## 1. 포트·호스트 (docker compose 서비스명 = 호스트명)

| 서비스 | 컨테이너 포트 | 호스트 포트 | 프로필 |
|---|---|---|---|
| hivemq (Enterprise Broker) | 1883, 8080(Control Center) | 1883, 8880 | core |
| hivemq-edge | 1883, 8080(UI) | 1884, 8890 | core |
| kafka (Confluent cp-server, KRaft) | 9092(내부), 29092(외부) | 29092 | core |
| schema-registry | 8081 | 8881 | core |
| connect (cp-kafka-connect + MQTT Source) | 8083 | 8883 | core |
| oracle (Oracle AI Database 26ai Free) | 1521 | 1521 | core |
| timescale (PostgreSQL 18 + TimescaleDB) | 5432 | 5432 | core |
| keycloak | 8080 | 8180 | core |
| process-sim | 8100(REST), 50051(gRPC), 5020(Modbus TCP) | 8100, 50051, 5020 | core |
| plant-sim-opcua | 4840(OPC UA), 8111(health) | 4840, 8111 | core |
| edge-collector | 8110(health/metrics) | 8110 | core |
| api-gateway | 8080 | 8080 | core |
| production-svc | 8081 | 8081 | core |
| asset-svc | 8082 | 8082 | core |
| she-svc | 8083 | 8083 | core |
| historian-svc | 8084 | 8084 | core |
| batch-svc | 8085 | 8085 | core |
| console-web / twin-web / she-mobile (nginx) | 80 | 3000 / 3001 / 3002 | core |
| ai-anomaly / ai-softsensor / ai-energy | 8201 / 8202 / 8203 | 동일 | ai |
| ai-rag / ai-vision | 8204 / 8205 | 동일 | ai |
| ollama | 11434 | 11434 | ai |
| mlflow | 5000 | 5000 | ai |
| airflow (standalone) | 8080 | 8280 | ai |
| camunda (Zeebe+Operate+Tasklist) | 8080, 26500, 9600 | 8090, 26500, 9600 | workflow |
| ignition | 8088 | 8088 | scada |
| node-red (현장 연계 프로토타입) | 1880 | 1880 | scada |
| prometheus / grafana / loki / tempo / otel-collector | 9090 / 3000 / 3100 / 3200 / 4317·4318 | 9090 / 3300 / 3100 / 3200 / 4317·4318 | ops |

## 2. 태그 사전 (process-sim이 소유)

태그 ID 형식: `{설비ID}.{측정명}`. OPC UA NodeId: `ns={urn:plantax:sim};s={태그ID}`. Sparkplug metric name = 태그 ID. Timescale `tag` 컬럼 = 태그 ID.

| 태그 ID | 단위 | 설비 | 설명 | 정상 범위 |
|---|---|---|---|---|
| C-101.FEED_FLOW | t/h | C-101 | 원유 투입량 | 440–460 |
| C-101.TOP_TEMP | °C | C-101 | 상압탑 탑정 온도 | 118–124 |
| C-101.TOP_PRESS | kg/cm²g | C-101 | 탑정 압력 | 1.1–1.3 |
| C-101.REFLUX_FLOW | t/h | C-101 | 환류량 | 95–110 |
| C-101.REFLUX_RATIO | - | C-101 | 환류비(환류/나프타) | 1.3–1.7 |
| C-101.TRAY10_TEMP | °C | C-101 | 10단 온도 | 175–185 |
| C-101.TRAY20_TEMP | °C | C-101 | 20단 온도 | 245–255 |
| C-101.BOTTOM_TEMP | °C | C-101 | 탑저 온도 | 340–350 |
| C-101.NAPHTHA_DRAW_TEMP | °C | C-101 | 나프타 인출 온도 | 145–155 |
| C-101.LPG_FLOW | t/h | C-101 | LPG 생산량 | ≈ 2.5% feed |
| C-101.NAPHTHA_FLOW | t/h | C-101 | 나프타 | ≈ 15% |
| C-101.KERO_FLOW | t/h | C-101 | 등유 | ≈ 12% |
| C-101.DIESEL_FLOW | t/h | C-101 | 경유 | ≈ 25% |
| C-101.RESID_FLOW | t/h | C-101 | 잔사유 | ≈ 45.2% |
| H-101.OUTLET_TEMP | °C | H-101 | 가열로 출구 온도 | 355–365 |
| H-101.FUEL_FLOW | t/h | H-101 | 연료 사용량 | 9–10.5 |
| H-101.O2 | % | H-101 | 배가스 O2 | 1.5–5 (초기 4.0) |
| H-101.FLUE_TEMP | °C | H-101 | 배가스 온도 | 170–200 |
| H-101.CO | ppm | H-101 | 배가스 CO | < 100 |
| H-101.EFFICIENCY | % | H-101 | 열효율 | 85–92 |
| P-101.FLOW | t/h | P-101 | 원유 이송량(=FEED_FLOW) | 440–460 |
| P-101.DISCH_PRESS | kg/cm²g | P-101 | 토출 압력 | 14–16 |
| P-101.VIB | mm/s | P-101 | 베어링 진동 RMS | 1.8–2.3 (정상) / 7.1 고장 |
| P-101.BRG_TEMP | °C | P-101 | 베어링 온도 | 63–68 |
| P-101.CURRENT | A | P-101 | 모터 전류 | 118–123 |
| GD-101.H2S / GD-102.H2S | ppm | GD-10x | 가스감지기 H2S (Modbus 전용) | 0–1 |
| GD-101.LEL / GD-102.LEL | %LEL | GD-10x | 가연성가스 | 0–1 |
| GD-101.O2 / GD-102.O2 | % | GD-10x | 산소 | 20.7–21.0 |

- OPC UA·Sparkplug·gRPC `values`에는 `GD-*`를 **포함하지 않는다**(가스는 Modbus → HiveMQ Edge 경로 전용). REST `/api/sim/snapshot`에는 모두 포함.
- 모든 값에 가우시안 노이즈(σ = 정상폭의 2%) 적용. 시뮬레이터 `SIM_SEED`(기본 42)로 재현 가능.

### 2.1 물리 모델 (구현 기준값)

- 시간 배율 `timeScale`(기본 60): 실제 1초 = 시뮬레이션 60초. `POST /api/sim/time-scale`로 변경(1–3600).
- 샘플 주기: 실시간 1초마다 1 스냅샷 발행(시뮬레이션 내부 적분 dt = timeScale초).
- **펌프 열화**: 열화 진행도 d ∈ [0,1], `durationSimHours`(기본 48) 동안 선형 증가. f(d) = 0.3d + 0.7d³.
  - VIB = 2.0·(1 + 2.55·f) (+노이즈 σ0.05). d=1에서 7.1 mm/s = 고장(이후 VIB 7.1 유지, FLOW 0 → 트립).
  - BRG_TEMP = 65 + 25·f, CURRENT = 120 + 8·f.
  - 고장 30 시뮬레이션 시간 전(d = 0.375)에 VIB ≈ 2.76 → ai-anomaly가 이 시점 전후에 WARNING을 내야 한다.
  - `pump-repair` 시 d = 0으로 복귀.
- **가열로**: 
  - 효율 η(%) = 92.0 − 1.7·(O2 − 2.0) (O2 ≥ 2.0), η = 92.0 − 6.0·(2.0 − O2)² (O2 < 2.0).
  - CO(ppm) = 30 + 2000·max(0, 1.8 − O2)².
  - FLUE_TEMP = 175 + 6·(O2 − 2.0).
  - 열부하 Q(Gcal/h) = FEED_FLOW × 0.19, 연료 LHV = 10 Gcal/t → FUEL_FLOW = Q / (10 · η/100).
  - O2는 설정값 `H-101.O2_SP`(기본 4.0)로 1차 지연(시정수 10 sim min) 추종.
  - 기준 경제성: 연료 단가 650,000 KRW/t, 배출계수 3.15 tCO2/t. O2 4.0→2.0 시 연료 약 3.7% 절감.
- **소프트센서 실측(T95, 나프타 95% 증류점 °C)**:
  - T95 = 168 + 0.9·(TOP_TEMP − 121) + 0.6·(NAPHTHA_DRAW_TEMP − 150) − 4.0·(REFLUX_RATIO − 1.5) + 0.02·(FEED_FLOW − 450) + 노이즈 σ0.4.
  - 실험실 시료: 4 시뮬레이션 시간마다 1건(`GET /api/sim/lab/latest`).
- **바이패스 운전(`bypass` 시나리오)**: FEED_FLOW 450→380 t/h(30 sim min 램프), TOP_TEMP +3°C, NAPHTHA_DRAW_TEMP +4°C, REFLUX_RATIO −0.15 → T95 약 +5°C, 수율 변화(나프타 −1.0%p, 경유 +0.8%p).
- **물질수지**: 산출 합 = FEED × (1 − 손실 0.3%). `meter-fault` 시나리오는 RESID_FLOW 지시값에 +6% 바이어스(불균형 약 −2.4% → ±2% 경보 발생).
- **가스 누출(`gas-leak`)**: 지정 감지기/가스에 대해 peak까지 5 sim min 상승, 유지, 감소(총 `durationSimMin`).

## 3. process-sim API (Python, REST :8100 / gRPC :50051 / Modbus :5020)

### 3.1 REST
| 메서드 | 경로 | 요청 | 응답 |
|---|---|---|---|
| GET | /api/sim/tags | - | `[{"name","unit","equipment","description","lo","hi"}]` |
| GET | /api/sim/snapshot | - | `{"ts","simTimeMs","simClockH","values":{태그:값}}` |
| GET | /api/sim/state | - | `{"timeScale","simClockH","scenarios":{"pumpDegradation":{"active","progress","durationSimHours"},"bypass":{"active"},"gasLeaks":[...],"meterFault":{"active"}},"setpoints":{"H-101.O2_SP":4.0,"C-101.FEED_SP":450}}` |
| POST | /api/sim/time-scale | `{"scale":600}` | state |
| POST | /api/sim/setpoints | `{"H-101.O2_SP":2.0}` | state |
| POST | /api/sim/scenarios/pump-degradation | `{"durationSimHours":48}` | state |
| POST | /api/sim/scenarios/pump-repair | - | state |
| POST | /api/sim/scenarios/bypass | `{"active":true}` | state |
| POST | /api/sim/scenarios/gas-leak | `{"detectorId":"GD-101","gas":"H2S","peak":25,"durationSimMin":60}` | state |
| POST | /api/sim/scenarios/meter-fault | `{"active":true}` | state |
| POST | /api/sim/reset | - | state (모든 시나리오 해제, 초기 설정값) |
| GET | /api/sim/lab/latest | - | `{"sampleId":"LAB-000012","sampleTs","simClockH","t95"}` |
| GET | /api/sim/lab?limit=20 | - | 위 객체 배열(최신순) |

### 3.2 gRPC (`proto/plantsim/v1/plantsim.proto`)
- `StreamTags(StreamTagsRequest{interval_ms})` → `stream TagSnapshot{ts, sim_time_ms, sim_clock_h, values}` (GD-* 제외).
- `GetTagMeta` → 태그 메타(GD-* 제외). `uom`은 OPC UA EngineeringUnits 표시명.

### 3.3 Modbus TCP (unit id 1, Holding Registers, UINT16, 값 ×10 정수)
| 주소 | 태그 |
|---|---|
| 0 | GD-101.H2S |
| 1 | GD-101.LEL |
| 2 | GD-101.O2 |
| 3 | GD-102.H2S |
| 4 | GD-102.LEL |
| 5 | GD-102.O2 |

## 4. OPC UA (plant-sim-opcua, C#)

- Endpoint: `opc.tcp://plant-sim-opcua:4840/plantax`, SecurityPolicy None + Basic256Sha256 허용, 익명 로그인 허용, 클라이언트 인증서 자동 신뢰(개발용, ADR에 명시).
- Namespace URI: `urn:plantax:sim`.
- 주소공간(ISA-95): `Objects/ULSAN(Site)/CDU(Area)/CDU-1(Unit)/{C-101,H-101,P-101}(Equipment)/{측정명}`.
- 변수 NodeId 문자열 = 태그 ID(`P-101.VIB`), DataType Double, EngineeringUnits·Description 속성, 품질 Good, SourceTimestamp = 스냅샷 ts.
- 1초 주기 gRPC 스트림으로 값 갱신. gRPC 연결 끊김 시 품질 `UncertainLastUsableValue`, 지수 백오프 재연결.

## 5. MQTT (HiveMQ Enterprise, `hivemq:1883`)

| 토픽 | 발행자 | QoS | 페이로드 |
|---|---|---|---|
| `spBv1.0/ULSAN/NBIRTH/edge-01` | edge-collector | 1 | Sparkplug JSON(아래), metrics = `bdSeq`, `Node Control/Rebirth` |
| `spBv1.0/ULSAN/NDEATH/edge-01` | edge-collector(LWT) | 1 | `{"timestamp","metrics":[{"name":"bdSeq","value":n}]}` |
| `spBv1.0/ULSAN/DBIRTH/edge-01/CDU` | edge-collector | 1 | 전체 태그 metrics(+`properties.unit`) |
| `spBv1.0/ULSAN/DDATA/edge-01/CDU` | edge-collector | 1 | 변경 태그 metrics(1초 배치) |
| `plantax/gas/{detectorId}/{gas}` | HiveMQ Edge(브리지 경유) | 1 | HiveMQ Edge Modbus 페이로드(아래) |
| `plantax/vision/ppe/{cameraId}` | ai-vision | 1 | PPE 위반 이벤트(§6.6) |

### 5.1 Sparkplug B 페이로드 (JSON 인코딩, ADR-003)
```json
{
  "timestamp": 1765000000000,
  "seq": 17,
  "site": "ULSAN",
  "edge": "edge-01",
  "device": "CDU",
  "simClockH": 12.5,
  "metrics": [
    {"name": "P-101.VIB", "timestamp": 1765000000000, "dataType": "Double", "value": 2.03, "quality": "GOOD"}
  ]
}
```
- `seq` 0–255 순환. `quality`: `GOOD|UNCERTAIN|BAD`. Store&Forward 재전송분은 `"historical": true` 추가, 원래 timestamp 유지.

### 5.2 HiveMQ Edge 가스 페이로드
- HiveMQ Edge Modbus 어댑터 `includeTimestamp=true`, `includeTagNames=true` 출력. 예: `{"value":250,"timestamp":1765000000000,"tagName":"GD-101.H2S"}`.
- 소비자는 `value`가 숫자 또는 `[{"value":n}]` 배열이어도 처리해야 하며, 실제 물리값 = 정수값 / 10.
- detectorId·gas는 MQTT 토픽(= Kafka 키)에서 추출하고, 실패 시 `tagName`에서 추출.

## 6. Kafka (Confluent Platform, `kafka:9092`)

- 모든 값은 UTF-8 JSON(Schema Registry 와이어 포맷 아님). JSON Schema는 `contracts/schemas/*.json`에 두고 `schema-init`이 Schema Registry 주제 `{topic}-value`로 등록(계약 레지스트리·호환성 검사 용도).
- MQTT Source Connector 산출 토픽의 키 = MQTT 토픽 문자열, 값 = 원본 바이트.
- 보존 7일, 파티션 3(단일 브로커, RF 1).

| 토픽 | 생산자 | 소비자 | 키 |
|---|---|---|---|
| plant.tag.raw | connect(mqtt-tags) | historian, ai-anomaly, ai-softsensor | MQTT 토픽 |
| plant.gas.raw | connect(mqtt-gas) | historian, she-svc | MQTT 토픽 |
| she.ppe.violation | connect(mqtt-ppe) | she-svc, historian | MQTT 토픽 |
| plant.tag.1m | historian | production-svc | 태그 ID |
| asset.anomaly | ai-anomaly | asset-svc, historian | 설비 ID |
| she.gas.alarm | she-svc | historian | 감지기 ID |
| prod.softsensor | ai-softsensor | production-svc, historian | 단위(CDU-1) |
| plant.event | production/asset/she-svc | historian | 소스 |

### 6.1 plant.tag.1m
`{"tag":"P-101.VIB","bucket":1765000000000,"avg":2.01,"min":1.95,"max":2.08,"count":60}` — historian이 1분(실시간) 버킷 종료 시 발행.

### 6.2 asset.anomaly
```json
{"eventId":"uuid","ts":1765000000000,"simClockH":18.1,"equipmentId":"P-101","score":0.82,"threshold":0.6,
 "severity":"WARNING","rulHours":29.4,
 "contributions":[{"tag":"P-101.VIB","value":0.61},{"tag":"P-101.BRG_TEMP","value":0.27},{"tag":"P-101.CURRENT","value":0.12}],
 "modelVersion":"pump-anomaly@3"}
```
- severity: `NORMAL|WARNING|CRITICAL` (score ≥ threshold → WARNING, rulHours < 12 또는 score ≥ 0.9 → CRITICAL).
- 발행 조건: severity 변화 시 즉시, 비정상 지속 중에는 실시간 30초마다 1건. NORMAL 복귀 시 1건.
- `rulHours`는 시뮬레이션 시간 단위.

### 6.3 she.gas.alarm
`{"alarmId":"uuid","ts","detectorId":"GD-101","gas":"H2S","value":12.5,"unit":"ppm","level":"FIRST","threshold":10,"state":"RAISED"}`
- 경보 기준: H2S 1차 10 / 2차 15 ppm, LEL 1차 10 / 2차 25 %, O2 1차 < 19.5 또는 > 23.5, 2차 < 18.0.
- state `RAISED|ESCALATED|CLEARED`. 동일 감지기·가스는 상태 변화 시에만 발행.

### 6.4 prod.softsensor
`{"ts","simClockH","unit":"CDU-1","target":"NAPHTHA_T95","value":171.8,"ciLo":170.9,"ciHi":172.7,"modelVersion":"softsensor-t95@2","shap":[{"tag":"C-101.TOP_TEMP","value":1.4}]}` — 실시간 10초마다.

### 6.5 plant.event
`{"eventId","ts","type":"WO_CREATED|WO_STATUS|PTW_STATUS|GAS_TEST|MOC|INCIDENT|SETPOINT|SOFTSENSOR_RETRAIN","source":"asset-svc","equipmentId":"P-101","refId":"WO-2026-0001","message":"예지보전 작업오더 초안 생성","payload":{}}`

### 6.6 she.ppe.violation
`{"eventId","ts","cameraId":"CAM-01","zone":"P-101 정비구역","violation":"NO_HELMET|NO_VEST|RESTRICTED_ZONE","confidence":0.87,"bbox":[x,y,w,h],"snapshotUrl":"/api/ai/vision/snapshots/{eventId}.jpg","modelVersion":"ppe-yolo26n@1"}`

## 7. 도메인 REST (Spring Boot, 게이트웨이 `http://localhost:8080` 경유)

게이트웨이 라우팅(접두사 유지, StripPrefix 없음):

| 경로 | 대상 |
|---|---|
| /api/sim/** | process-sim:8100 |
| /api/historian/**, /ws | historian-svc:8084 |
| /api/production/** | production-svc:8081 |
| /api/asset/** | asset-svc:8082 |
| /api/she/** | she-svc:8083 |
| /api/batch/** | batch-svc:8085 |
| /api/ai/anomaly/** · softsensor · energy · rag · vision | 8201 · 8202 · 8203 · 8204 · 8205 |

### 7.1 historian-svc (TimescaleDB)
| 메서드 | 경로 | 응답 |
|---|---|---|
| GET | /api/historian/tags | 태그 메타(§2) |
| GET | /api/historian/tags/latest | `{"ts","simClockH","values":{...}}` (GD-* 포함) |
| GET | /api/historian/series?tags=P-101.VIB,P-101.BRG_TEMP&from=&to=&bucket=10s | `{"P-101.VIB":[[ts,value],...]}` (from/to epoch ms, 기본 최근 15분, bucket `raw|10s|1m|1h`) |
| GET | /api/historian/stats?from=&to= | `{"rows","tags","firstTs","lastTs","gapsOver5s"}` (장애 복구 검증용) |
| GET | /api/historian/events?limit=100 | 최근 이벤트 envelope 목록 |

- STOMP over WebSocket `ws://localhost:8080/ws`(네이티브 WebSocket, SockJS 없음).
  - `/topic/tags`: 1초마다 `{"ts","simClockH","values":{...}}`.
  - `/topic/events`: `{"kind":"ANOMALY|GAS_ALARM|PPE|SOFTSENSOR|PLANT_EVENT","ts","payload":{원본}}`.
- Timescale 스키마: `tag_meta(tag pk, unit, equipment, description, lo, hi)`, `tag_value(ts timestamptz, tag text, value double precision, quality smallint)` 하이퍼테이블, `tag_value_1m` 연속집계, 압축 7일 후, 원본 보존 30일, 1분 집계 보존 1년.

### 7.2 production-svc (Oracle, 스키마 PRODUCTION)
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/production/kpi/today | `{"date","crudeFeedT","products":{"LPG","NAPHTHA","KEROSENE","DIESEL","RESIDUE"},"yieldPct":{...},"massBalance":{"inT","outT","lossT","imbalancePct","alarm"},"energy":{"fuelT","fuelIntensity"}}` |
| GET | /api/production/mass-balance?hours=24 | 시간별 `[{"hour","inT","outT","imbalancePct","alarm"}]` (±2% 초과 alarm=true) |
| GET | /api/production/results?days=7 | 일별 실적 |
| GET/POST | /api/production/plans | `{"planDate","crudeFeedT","targets":{...}}` |
| GET | /api/production/softsensor?hours=6 | `[{"ts","value","ciLo","ciHi","labValue"}]` — 예측 행은 `labValue=null`, 실험실 행은 `value·ciLo·ciHi=null` |
| GET | /api/production/softsensor/latest | `{"prediction":{"ts","value","ciLo","ciHi","modelVersion"}\|null,"lab":{"sampleId","sampleTs","t95","predictedT95","errorPct"}\|null,"errorPct","mapePct","mapeSamples","mapeThresholdPct","retrainRecommended"}` |
| GET | /api/production/lab-results?limit=20 | 실험실 결과 |

- `plant.tag.1m`을 소비해 시간·일 실적 적재. process-sim `/api/sim/lab/latest`를 30초마다 폴링해 LAB_RESULT 적재. MAPE가 3%를 넘으면 `plant.event`(type `SOFTSENSOR_RETRAIN`) 발행.

### 7.3 asset-svc (Oracle, 스키마 ASSET)
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/asset/equipment | `[{"id":"P-101","name","iso14224Class":"PU","unit":"CDU-1","criticality":"A","status":"RUNNING","health":{"score","severity","rulHours","updatedAt"}}]` |
| GET | /api/asset/equipment/{id} | 상세 + 하위 유지보수 항목 |
| GET | /api/asset/equipment/{id}/anomalies?hours=24 | asset.anomaly 이력 |
| GET | /api/asset/work-orders?status= | 작업오더 목록 |
| POST | /api/asset/work-orders | `{"equipmentId","title","description","priority":"P1|P2|P3","type":"CM|PM|PDM"}` |
| GET | /api/asset/work-orders/{woNo} | 상세 + history |
| POST | /api/asset/work-orders/{woNo}/transition | `{"action":"SUBMIT|PLAN|APPROVE|START|COMPLETE|EVALUATE|REJECT|CANCEL","comment"}` |
| GET | /api/asset/reliability | `[{"equipmentId","mtbfH","mttrH","availabilityPct"}]` |
| GET | /api/asset/failure-modes/pareto | `[{"mode","count"}]` |
| GET | /api/asset/pm-plans | 예방정비 계획 |

- WO 상태: `DRAFT → REQUESTED → PLANNED → APPROVED → IN_PROGRESS → COMPLETED → EVALUATED`, 분기 `REJECTED`, `CANCELLED`. 번호 `WO-{yyyy}-{0001}`.
- `asset.anomaly`가 WARNING 이상이고 해당 설비에 열린 PDM WO가 없으면 DRAFT(type PDM, priority P2/CRITICAL이면 P1) 자동 생성 + `plant.event(WO_CREATED)` 발행.
- 시드: C-101(CL), H-101(FH), P-101(PU), P-101B(PU, 예비), GD-101/102(FG), 과거 WO·고장 이력(MTBF 계산용).

### 7.4 she-svc (Oracle, 스키마 SHE, Camunda 8 선택)
작업허가(PTW) 상태: `REQUESTED → RISK_ASSESSED → GAS_TEST_PENDING → LOTO_PENDING → APPROVAL_PENDING → APPROVED → IN_PROGRESS → CLOSED`, 분기 `REJECTED`, `CANCELLED`. 번호 `PTW-{yyyy}-{0001}`. 작업유형 `HOT|COLD|CONFINED|ELECTRICAL`.

| 메서드 | 경로 | 요청/응답 |
|---|---|---|
| POST | /api/she/permits | `{"equipmentId","workType","description","plannedStart","plannedEnd","workOrderNo"}` → 201 Permit (simopsConflicts 경고 포함) |
| GET | /api/she/permits?status= | 목록 |
| GET | /api/she/permits/{permitNo} | Permit 상세 |
| POST | /api/she/permits/{no}/risk-assessment/regenerate | AI 초안 재생성 |
| POST | /api/she/permits/{no}/risk-assessment/confirm | RISK_ASSESSED → GAS_TEST_PENDING |
| POST | /api/she/permits/{no}/gas-tests | `{"h2sPpm","lelPct","o2Pct","measuredBy","detectorId"}` → 201 `{"id","result":"PASS|FAIL","violations":["H2S 15.0ppm ≥ 10ppm"],"measuredAt"}` |
| POST | /api/she/permits/{no}/loto | `{"points":[{"tag":"P-101-MV-01","isolationType":"VALVE|ELECTRICAL|BLIND","lockNo"}],"verifiedBy"}` |
| POST | /api/she/permits/{no}/approve | 게이트 위반 시 409 `GAS_TEST_REQUIRED` / `LOTO_REQUIRED` / `SIMOPS_CONFLICT` / `INVALID_STATE` |
| POST | /api/she/permits/{no}/reject | `{"reason"}` |
| POST | /api/she/permits/{no}/start · /close · /cancel | 상태 전이 |

Permit 객체:
```json
{"permitNo":"PTW-2026-0001","equipmentId":"P-101","workType":"HOT","description":"...","status":"GAS_TEST_PENDING",
 "requestedBy":"mt1","plannedStart":"...","plannedEnd":"...","workOrderNo":"WO-2026-0007",
 "riskAssessment":{"hazards":["..."],"controls":["..."],"requiredPpe":["..."],"sources":[{"docId","title","chunkId"}],"model":"qwen3:1.7b","generatedAt":"...","confirmed":false},
 "gasTests":[{"id","h2sPpm","lelPct","o2Pct","result","violations":[],"measuredBy","measuredAt"}],
 "lotoPoints":[{"tag","isolationType","lockNo","verifiedBy","verifiedAt"}],
 "simopsConflicts":[{"permitNo","status","equipmentId"}],
 "history":[{"from","to","by","at","comment"}],
 "allowedActions":["CONFIRM_RISK","GAS_TEST","LOTO","APPROVE","REJECT","START","CLOSE","CANCEL"],
 "processInstanceKey":"2251799813685249"}
```
- **가스측정 게이트**: H2S < 10 ppm, LEL < 10 %(HOT 작업은 < 1 %), 19.5 ≤ O2 ≤ 23.5. FAIL이면 상태 유지(GAS_TEST_PENDING) + `plant.event(GAS_TEST)`; PASS면 LOTO_PENDING.
- 승인 시 최신 가스측정이 PASS이고 2시간(실시간) 이내여야 함. 아니면 409 `GAS_TEST_REQUIRED`, 상태를 GAS_TEST_PENDING으로 되돌림.
- SIMOPS: 같은 설비에 APPROVED·IN_PROGRESS 허가가 계획시간 중첩 시 생성 시 경고, 승인 시 409.
- 위험성평가 초안: 생성 직후 비동기로 ai-rag `POST /api/ai/rag/ptw-risk` 호출. 실패 시 작업유형별 기본 템플릿(`model":"template"`).
- Camunda 8(`PLANTAX_CAMUNDA_ENABLED=true`): BPMN `ptw-process` 인스턴스 생성(변수 permitNo·equipmentId·workType), 서비스 태스크 job type `ptw-risk-assessment`를 she-svc 워커가 처리, 이후 메시지 이벤트 `ptw-risk-confirmed`, `ptw-gas-test-passed`, `ptw-loto-verified`, `ptw-approved`, `ptw-closed`(correlationKey = permitNo). 비활성 시 동일 상태기계를 로컬로 실행.

기타 SHE API:
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/she/gas/detectors | `[{"id":"GD-101","location":"P-101 인근","x":12.5,"z":-3.0,"readings":{"H2S","LEL","O2"},"level":"NORMAL|FIRST|SECOND","updatedAt"}]` |
| GET | /api/she/gas/alarms?active=true | 가스 경보 |
| POST | /api/she/gas/alarms/{id}/ack | 확인 |
| GET | /api/she/ppe/violations?hours=24 | PPE 이벤트 |
| GET | /api/she/ppe/heatmap | `[{"zone","count"}]` |
| GET/POST | /api/she/incidents | `{"type":"NEAR_MISS|INCIDENT","title","description","unit","equipmentId","whys":[...],"actions":[{"description","owner","dueDate","status"}]}` |
| GET/POST | /api/she/mocs | `{"title","equipmentId","changeType":"SETPOINT|EQUIPMENT|PROCEDURE","before","after","reason"}` |
| POST | /api/she/mocs/{id}/approve | MOC 승인(SETPOINT 유형이면 process-sim 설정값 적용) |

### 7.5 batch-svc (Spring Batch, 스키마 BATCH)
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/batch/jobs | 잡 실행 이력 |
| POST | /api/batch/jobs/{jobName}/run | `dailyKpiJob`, `retentionJob` 수동 실행 |
| GET | /api/batch/kpi?days=30 | 일일 KPI(`date, crudeFeedT, naphthaYieldPct, fuelIntensity, woOpened, woClosed, ptwIssued, gasAlarms, ppeViolations`) |
| GET | /api/batch/reports/daily?date= | 일일 생산보고 JSON |

- `dailyKpiJob`: 매일 00:10(설정 가능) production·asset·she REST 집계 → KPI_DAILY.

## 8. AI REST (Python FastAPI)

### 8.1 ai-anomaly (:8201)
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/ai/anomaly/status | `{"model":"pump-anomaly","version","threshold","trainedAt","metrics":{...}}` |
| GET | /api/ai/anomaly/scores/latest | `[{"equipmentId","score","severity","rulHours","contributions","ts","simClockH"}]` |
| GET | /api/ai/anomaly/scores?equipmentId=P-101&limit=300 | 점수 이력 |
| POST | /api/ai/anomaly/score | `{"equipmentId","window":[{"ts","values":{...}}]}` → 점수 |
| POST | /api/ai/anomaly/train | 재학습 + MLflow 등록 |
- 모델: LSTM-AutoEncoder(PyTorch) 재구성 오차 + Isolation Forest 앙상블, SHAP 대신 태그별 재구성 오차 기여도. RUL: VIB 추세를 열화곡선 f(d)에 적합해 7.1 mm/s 도달 시각 외삽(시뮬레이션 시간).

### 8.2 ai-softsensor (:8202)
`GET /api/ai/softsensor/latest`, `POST /api/ai/softsensor/predict {"values":{...}}` → `{"value","ciLo","ciHi","shap":[...]}`, `GET /api/ai/softsensor/status`, `POST /api/ai/softsensor/train`. LightGBM + SHAP(TreeExplainer), 분위수 회귀로 신뢰구간.

### 8.3 ai-energy (:8203)
- `GET /api/ai/energy/recommendation` → 
```json
{"ts","current":{"o2":4.0,"fuelTph":9.65,"efficiencyPct":88.6,"flueTemp":187,"coPpm":30},
 "recommended":{"o2":2.0,"fuelTph":9.29,"efficiencyPct":92.0,"coPpm":30},
 "savings":{"fuelPct":3.7,"fuelTpd":8.6,"krwPerDay":5590000,"co2Tpd":27.1},
 "constraints":{"coMaxPpm":100,"o2Min":1.5},"modelVersion":"heater-eff@1"}
```
- `POST /api/ai/energy/optimize {"o2","fuelTph","flueTemp","feedTph"}`(What-if) → 위와 같은 형식. `GET /api/ai/energy/status`.
- 이력 회귀(효율 = g(O2, FLUE_TEMP)) + SciPy/Pyomo 제약 최적화(CO ≤ 100, O2 ≥ 1.5).

### 8.4 ai-rag (:8204)
| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /api/ai/rag/ask | `{"question","k":4}` → `{"answer","sources":[{"docId","title","chunkId","text","score"}],"model","grounded":true}` |
| POST | /api/ai/rag/ask/stream | SSE: `event: token` data 문자열, `event: sources` data JSON, `event: done` |
| POST | /api/ai/rag/ptw-risk | `{"equipmentId","workType","description"}` → `{"hazards":[],"controls":[],"requiredPpe":[],"gasTestRequired":true,"sources":[],"model"}` |
| POST | /api/ai/rag/ingest | 코퍼스 재색인 → `{"documents","chunks"}` |
| GET | /api/ai/rag/documents | 문서 목록 |
| GET | /api/ai/rag/status | `{"llmProvider","llmModel","embedModel","chunks"}` |
- Oracle AI Vector Search: 테이블 `RAG.DOC_CHUNK(id, doc_id, title, chunk_no, text CLOB, embedding VECTOR(*, FLOAT32))`, `VECTOR_DISTANCE(embedding, :q, COSINE)`.
- LangGraph 그래프: retrieve → rerank → generate → verify_citations. LLM 프로바이더 `LLM_PROVIDER=ollama|github|none`; 실패 시 추출형(extractive) 답변으로 폴백, `model:"extractive"`.
- 임베딩: Ollama `nomic-embed-text`(768차원), 미가용 시 결정적 해시 임베딩(384차원)으로 폴백(차원별 별도 테이블 행에 embedder명 저장).

### 8.5 ai-vision (:8205)
| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | /api/ai/vision/detect | multipart `image` → `{"detections":[{"cls","confidence","bbox"}],"violations":[...]}` |
| POST | /api/ai/vision/simulate | `{"cameraId":"CAM-01","zone":"P-101 정비구역","scenario":"NO_HELMET|COMPLIANT"}` → 샘플 이미지 추론 후 위반 시 MQTT 발행, 이벤트 반환 |
| GET | /api/ai/vision/events?limit=50 | 최근 이벤트 |
| GET | /api/ai/vision/snapshots/{eventId}.jpg | 스냅샷 |
| GET | /api/ai/vision/status | 모델·카메라 상태 |
- YOLO26(ultralytics) 사람 탐지 + 머리 영역 안전모 판별(파인튜닝 가중치가 있으면 사용, 없으면 HSV 색상 휴리스틱). 결정적 샘플 이미지 사용.

## 9. 보안 (Keycloak `plantax` 렐름)

- 발급자(issuer): `http://localhost:8180/realms/plantax`(`KC_HOSTNAME=http://localhost:8180`). 서비스 내부 JWK: `http://keycloak:8080/realms/plantax/protocol/openid-connect/certs`.
- 클라이언트: `plantax-web`(public, PKCE S256, redirect `http://localhost:3000/*`, `:3001/*`, `:3002/*`, `http://localhost:5173/*`, `:5174/*`, `:5175/*`), `plantax-cli`(public, direct access grants — 시연 스크립트·테스트용).
- 렐름 역할: `OPERATOR`, `MAINTAINER`, `SAFETY_MANAGER`, `PERMIT_AUTHORITY`, `ADMIN`. 사용자(비밀번호 = 사용자명): op1(OPERATOR), mt1(MAINTAINER), sm1(SAFETY_MANAGER), pa1(PERMIT_AUTHORITY), admin1(전체).
- 인가는 **api-gateway가 단독 수행**(JWT 검증 + 경로·메서드별 역할). 하위 서비스는 내부망 신뢰, 게이트웨이가 넣은 `X-User-Id`, `X-User-Roles` 헤더를 감사 로그에 사용(헤더 없으면 `system`).
  - GET: 인증 사용자 전체. `/ws`, `/actuator/health`: 공개.
  - POST `/api/she/permits/*/approve|reject`: PERMIT_AUTHORITY, ADMIN.
  - POST `/api/she/permits/*/risk-assessment/confirm`, `/api/she/mocs/*/approve`: SAFETY_MANAGER, ADMIN.
  - POST `/api/asset/work-orders/*/transition`(APPROVE): MAINTAINER, ADMIN(게이트웨이는 경로 단위만, 액션별 검사는 서비스).
  - POST `/api/sim/**`: OPERATOR, ADMIN.
  - 그 외 POST/PUT/DELETE: 인증 사용자.
- `PLANTAX_AUTH=none`이면 게이트웨이 인증 비활성(로컬 개발·테스트). 웹은 `/config.js`의 `authEnabled`로 동일 처리.
- CORS 허용 오리진: `http://localhost:3000,3001,3002,5173,5174,5175`.
- WebSocket(`/ws`) 핸드셰이크도 같은 오리진 목록으로 검사한다(`spring.cloud.gateway.server.webflux.websocket.allowed-origins`). 목록 밖 오리진은 403.

## 10. 엣지 (C#)

- edge-collector: OPC UA 구독(PublishingInterval 1000 ms, SamplingInterval 1000 ms, 태그별 절대 데드밴드 설정 `Deadband__{태그}`), Sparkplug JSON 발행(§5.1), MQTT 클라이언트 ID `edge-01`, clean start false.
- Store&Forward: SQLite `/data/buffer.db`, MQTT 미연결 시 적재(최대 24시간·500만 행), 재연결 시 시간순 재전송(`historical:true`) 후 실시간 재개.
- `/metrics`: `plantax_edge_buffered_messages`, `plantax_edge_published_total`, `plantax_edge_mqtt_connected`. `/health`: `{"status","mqttConnected","opcuaConnected","buffered"}`.

## 11. 환경 변수

| 이름 | 기본값 | 사용처 |
|---|---|---|
| KAFKA_BOOTSTRAP | kafka:9092 | 전 서비스 |
| MQTT_HOST / MQTT_PORT | hivemq / 1883 | edge-collector, ai-vision |
| SIM_URL | http://process-sim:8100 | production, she, ai-* |
| SIM_GRPC | process-sim:50051 | plant-sim-opcua |
| OPCUA_ENDPOINT | opc.tcp://plant-sim-opcua:4840/plantax | edge-collector |
| HISTORIAN_URL | http://historian-svc:8084 | ai-energy, batch |
| ORACLE_URL | jdbc:oracle:thin:@oracle:1521/FREEPDB1 | Java 트랜잭션 서비스 |
| ORACLE_DSN | oracle:1521/FREEPDB1 | ai-rag |
| ORACLE_USER / ORACLE_PASSWORD | 서비스별 스키마명 / plantax | |
| TSDB_URL | jdbc:postgresql://timescale:5432/historian (user plantax/plantax) | historian-svc |
| RAG_URL | http://ai-rag:8204 | she-svc |
| PLANTAX_CAMUNDA_ENABLED | false | she-svc |
| CAMUNDA_GRPC / CAMUNDA_REST | http://camunda:26500 / http://camunda:8080 | she-svc |
| PLANTAX_AUTH | keycloak | api-gateway |
| OLLAMA_BASE_URL | http://ollama:11434 | ai-rag |
| LLM_PROVIDER / LLM_MODEL | ollama / qwen3:1.7b | ai-rag |
| EMBED_MODEL | nomic-embed-text | ai-rag |
| GITHUB_TOKEN / GITHUB_MODELS_MODEL | - / openai/gpt-4.1-mini | ai-rag(LLM_PROVIDER=github) |
| MLFLOW_TRACKING_URI | http://mlflow:5000 (없으면 로컬 파일) | ai-* |
| OTEL_EXPORTER_OTLP_ENDPOINT / OTEL_EXPORTER_OTLP_PROTOCOL | (비어 있으면 비활성) / http/protobuf — ops 프로필 사용 시 `http://otel-collector:4318` | 전 서비스 |

## 12. 웹 런타임 설정 (`/config.js`)

```js
window.__PLANTAX_CONFIG__ = {
  apiBaseUrl: "http://localhost:8080",
  wsUrl: "ws://localhost:8080/ws",
  authEnabled: true,
  oidc: { authority: "http://localhost:8180/realms/plantax", clientId: "plantax-web" },
  links: { grafana: "http://localhost:3300", camunda: "http://localhost:8090", ignition: "http://localhost:8088", twin: "http://localhost:3001", mobile: "http://localhost:3002" }
};
```
