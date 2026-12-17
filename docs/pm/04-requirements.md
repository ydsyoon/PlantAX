# 04. 요구사항 정의서

> 가상 고객 "울산 ○○에너지 정유공장" PoC. 베이스라인 v1.0 = 2027-01-20(G1). 수용 기준의 API·규칙은 [interface-spec](../architecture/interface-spec.md)(§ 표기)을 따른다. 추적은 [05-rtm.md](05-rtm.md).

- 우선순위(MoSCoW): **M** 필수(PoC 성공 조건) / **S** 권장 / **C** 선택
- 요청자: 운전팀(OPR), 정비팀(MNT), 안전팀(SAF), IT팀(IT), OT보안(OTS), 고객 PM(CPM)
- 시간 표기: "sim h" = 시뮬레이션 시간(spec §0), 그 외 실시간

## 1. 기능 요구사항

### 1.1 생산 (FR-PRD)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-PRD-01 | 당일 생산 KPI(원유 투입량, 제품별 생산량·수율, 물질수지, 연료 원단위) 조회 | M | OPR | `GET /api/production/kpi/today`가 5개 제품·`yieldPct`·`massBalance`·`energy` 필드를 반환, UI-01 카드 표시 |
| FR-PRD-02 | 시간별 물질수지 계산 및 불균형 알람 | M | OPR | `meter-fault` 시나리오 활성 시 `/mass-balance?hours=24`의 해당 시간 `imbalancePct` > 2%, `alarm=true` |
| FR-PRD-03 | 생산계획 등록·조회 | S | CPM | `POST /api/production/plans` 201, 동일 `planDate` 조회 일치 |
| FR-PRD-04 | 일별 생산실적 조회(7일) | S | CPM | `/results?days=7` 일자별 실적 7건 |
| FR-PRD-05 | 소프트센서 예측 vs 실험실값 비교 | M | OPR | `/softsensor?hours=6`에 `value·ciLo·ciHi·labValue`, UI-07 차트 |
| FR-PRD-06 | 실험실 결과 자동 적재 및 오차 기반 재학습 트리거 | M | OPR | 30초 폴링으로 LAB_RESULT 적재, MAPE > 3% 시 `plant.event(SOFTSENSOR_RETRAIN)` 발행 |
| FR-PRD-07 | 일일 KPI 집계·일일 생산보고 | S | CPM | `dailyKpiJob` 00:10 실행 이력 `/api/batch/jobs`, `/api/batch/reports/daily?date=` JSON |

### 1.2 설비 (FR-AST)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-AST-01 | ISO 14224 분류 설비마스터 조회 | M | MNT | `/api/asset/equipment`에 C-101(CL)·H-101(FH)·P-101(PU)·P-101B·GD-101/102(FG), `health` 포함 |
| FR-AST-02 | 작업오더 생성 | M | MNT | `POST /work-orders` → `WO-{yyyy}-{0001}` 번호, 상태 DRAFT |
| FR-AST-03 | WO 라이프사이클 상태 전이 | M | MNT | DRAFT→REQUESTED→PLANNED→APPROVED→IN_PROGRESS→COMPLETED→EVALUATED, REJECTED/CANCELLED 분기. 허용되지 않은 전이 409, APPROVE는 MAINTAINER·ADMIN만 |
| FR-AST-04 | 예지보전 알람 기반 WO 자동 초안 | M | MNT | `asset.anomaly` WARNING 이상 + 열린 PDM WO 없음 → DRAFT(PDM, P2 / CRITICAL이면 P1) 1건만 생성 + `plant.event(WO_CREATED)` |
| FR-AST-05 | 신뢰성 지표(MTBF·MTTR·가용도) | S | MNT | `/reliability` 설비별 `mtbfH·mttrH·availabilityPct`, UI-04 |
| FR-AST-06 | 고장모드 파레토 | C | MNT | `/failure-modes/pareto` 내림차순 |
| FR-AST-07 | 설비별 이상 이력 조회 | M | MNT | `/equipment/P-101/anomalies?hours=24`가 `asset.anomaly` 이력 반환, UI-03 |
| FR-AST-08 | 예방정비(PM) 계획 조회 | C | MNT | `/pm-plans` 목록 |

### 1.3 안전환경 (FR-SHE)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-SHE-01 | 작업허가(PTW) 신청 | M | SAF | `POST /api/she/permits` 201, `PTW-{yyyy}-{0001}`, workType `HOT/COLD/CONFINED/ELECTRICAL`, WO 연결 가능 |
| FR-SHE-02 | AI 위험성평가 초안 생성·재생성·확정 | M | SAF | 신청 직후 비동기로 RISK_ASSESSED(hazards·controls·requiredPpe·sources), ai-rag 실패 시 `model:"template"`; 확정은 SAFETY_MANAGER·ADMIN만 → GAS_TEST_PENDING |
| FR-SHE-03 | 가스측정 게이트 | M | SAF | H2S < 10 ppm, LEL < 10 %(HOT < 1 %), 19.5 ≤ O2 ≤ 23.5. FAIL이면 상태 유지 + `violations` 메시지 + `plant.event(GAS_TEST)`, PASS면 LOTO_PENDING (CR-001 반영) |
| FR-SHE-04 | LOTO 격리점 등록·확인 | M | SAF | `POST /loto` 격리점(VALVE/ELECTRICAL/BLIND)·잠금번호·확인자 기록 → APPROVAL_PENDING |
| FR-SHE-05 | 허가 승인 게이트 | M | SAF | 최신 가스측정 PASS가 없거나 2시간 초과 시 409 `GAS_TEST_REQUIRED`(상태 GAS_TEST_PENDING 복귀), LOTO 미완 409 `LOTO_REQUIRED`, 상태 불일치 409 `INVALID_STATE`. PERMIT_AUTHORITY·ADMIN만 |
| FR-SHE-06 | SIMOPS 충돌 검사 | M | SAF | 동일 설비 APPROVED/IN_PROGRESS 허가와 계획시간 중첩 시 생성 응답 `simopsConflicts` 경고, 승인 시 409 `SIMOPS_CONFLICT` |
| FR-SHE-07 | 작업 시작·종료·취소·반려 | M | SAF | start/close/cancel/reject 전이와 `history` 기록(by·at·comment) |
| FR-SHE-08 | BPMN 워크플로 연동 | S | SAF | `PLANTAX_CAMUNDA_ENABLED=true`에서 `ptw-process` 인스턴스·메시지 상관, Operate에서 진행 확인. false면 동일 결과를 로컬 상태기계로 제공 |
| FR-SHE-09 | 가스감지기 실시간 모니터링·경보 단계 | M | SAF | H2S 1차 10/2차 15 ppm, LEL 10/25 %, O2 < 19.5·> 23.5 / < 18.0. 상태 변화 시에만 `she.gas.alarm` 발행, `/gas/alarms/{id}/ack` |
| FR-SHE-10 | PPE 위반 이벤트 적재·히트맵 | S | SAF | `she.ppe.violation` 소비 → `/ppe/violations`, `/ppe/heatmap` 구역별 건수 |
| FR-SHE-11 | 아차사고·사고 보고(5Why·개선조치) | S | SAF | `POST /incidents` NEAR_MISS/INCIDENT, `whys[]`, `actions[]` 추적 |
| FR-SHE-12 | PSM 변경관리(MOC) | M | SAF | `POST /mocs`, SAFETY_MANAGER 승인 시 SETPOINT 유형은 process-sim 설정값 반영 + `plant.event(MOC)` |

### 1.4 AI (FR-AI)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-AI-01 | 회전기기 이상 점수·심각도 | M | MNT | score ≥ threshold → WARNING, rulHours < 12 또는 score ≥ 0.9 → CRITICAL. 상태 변화 즉시·비정상 중 30초마다·NORMAL 복귀 시 1건 발행 |
| FR-AI-02 | 고장 사전 탐지 리드타임 | M | MNT | `pump-degradation`(48 sim h) 주입 시 고장(VIB 7.1) **≥ 24 sim h 전** WARNING(설계 기준점 30 sim h 전) |
| FR-AI-03 | RUL 추정·기여 태그 | M | MNT | `rulHours`(sim h)와 `contributions` 상위 3개 태그(합 ≈ 1) 반환, UI-03 표시 |
| FR-AI-04 | 나프타 T95 소프트센서 | M | OPR | `prod.softsensor` 10초 주기, 신뢰구간·SHAP 포함, 실험실값 대비 MAPE ≤ 3% |
| FR-AI-05 | 가열로 O2 최적 권고·What-if | M | OPR | `/api/ai/energy/recommendation` 초기 상태에서 권장 O2 ≈ 2.0, `fuelPct` ≈ 3.7, CO ≤ 100, O2 ≥ 1.5. `/optimize` What-if 동일 형식 |
| FR-AI-06 | 안전문서 RAG 질의응답 | M | SAF | `/ask` 답변 + 출처(docId·chunkId) + `grounded`, `/ask/stream` SSE(token·sources·done) |
| FR-AI-07 | PTW 위험성평가 초안 API | M | SAF | `/ptw-risk` hazards·controls·requiredPpe·gasTestRequired·sources, LLM 실패 시 `model:"extractive"` |
| FR-AI-08 | PPE 비전 탐지 | S | SAF | `/simulate` NO_HELMET → 위반 이벤트 + MQTT `plantax/vision/ppe/CAM-01` 발행, COMPLIANT → 위반 없음 |
| FR-AI-09 | 모델 재학습·등록·승격 | S | IT | 각 `/train` → MLflow 모델 버전 등록, 승격은 수동 승인, Airflow 주간 DAG |
| FR-AI-10 | 데이터 드리프트 모니터링 | C | IT | 입력 특성 PSI 계산, UI-11에 모델 버전·성능 추이·드리프트 표시 |

### 1.5 데이터·디지털트윈 (FR-DT)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-DT-01 | OT 태그 1초 수집·적재 | M | IT | OPC UA 25태그 → Sparkplug DDATA → `plant.tag.raw` → `tag_value`. 정상 운전 10분간 태그별 행 수 ≥ 590 |
| FR-DT-02 | 가스감지기 Modbus 수집 | M | SAF | Modbus HR 0~5 → HiveMQ Edge → `plantax/gas/{detectorId}/{gas}` → `plant.gas.raw`, 값 = 정수/10 |
| FR-DT-03 | Historian 조회 API | M | OPR | `/api/historian/tags/latest`(GD 포함), `/series`(raw·10s·1m·1h), `/stats`, `/events` |
| FR-DT-04 | 실시간 푸시 | M | OPR | STOMP `/topic/tags` 1초, `/topic/events`(ANOMALY·GAS_ALARM·PPE·SOFTSENSOR·PLANT_EVENT) |
| FR-DT-05 | 웹 3D 디지털트윈 | S | OPR | UI-10 설비 클릭 상세, 알람 설비 강조, O2 What-if 슬라이더, 60 fps·지연 < 1 s |
| FR-DT-06 | SCADA HMI | S | OPR | Ignition Perspective에서 OPC UA 태그 표시·공정 알람 |
| FR-DT-07 | 시뮬레이터 시나리오 제어 | M | CPM | `/api/sim/scenarios/*`, `/setpoints`, `/time-scale`는 OPERATOR·ADMIN만(게이트웨이 인가) |
| FR-DT-08 | 엣지 Store&Forward | M | OTS | MQTT 단절 시 SQLite 버퍼(최대 24h·500만 행), 재연결 시 시간순 `historical:true` 재전송 |

### 1.6 운영 (FR-OPS)

| ID | 요구사항 | 우선 | 요청 | 수용 기준 |
|---|---|---|---|---|
| FR-OPS-01 | 헬스·메트릭 표준 엔드포인트 | M | IT | Java `/actuator/health`·`/actuator/prometheus`, Python·C# `/health`(`{"status":"UP"}`)·`/metrics` |
| FR-OPS-02 | 알람 규칙 | M | IT | `alerts.yml` 5종(ServiceDown, ApiLatencyP95High, ApiErrorRateHigh, EdgeMqttDisconnected, EdgeBufferGrowing) 로드·발화 확인 |
| FR-OPS-03 | 종단 트레이스·로그 | S | IT | OTel → Tempo 트레이스, Loki 로그, Grafana에서 게이트웨이→서비스 스팬 연결 |
| FR-OPS-04 | 데이터 보존정책 | S | IT | Timescale 원본 30일·1분 집계 1년·7일 후 압축, `retentionJob` 수동 실행 가능 |
| FR-OPS-05 | 감사 로그 | M | OTS | 변경 API는 `X-User-Id`·`X-User-Roles` 기준 사용자 기록(헤더 없으면 `system`), Envers 이력 |
| FR-OPS-06 | GitOps 배포 | S | IT | `infra/helm/plantax` 차트를 Argo CD `plantax` Application으로 동기화(자동 prune·selfHeal) |
| FR-OPS-07 | 백업·복구 | M | IT | Oracle·Timescale·MLflow·엣지 버퍼 볼륨 백업 절차와 복구 리허설 1회 |

## 2. 비기능 요구사항 (NFR)

| ID | 분류 | 요구사항 | 우선 | 수용 기준 / 검증 |
|---|---|---|---|---|
| NFR-01 | 성능 | 조회 API 응답시간 | M | k6 `api-load.js` 50 VU: 읽기 **p95 < 300 ms**, 시계열 p95 < 500 ms, 오류율 < 1% |
| NFR-02 | 성능 | 수집 처리량 | S | PoC 25+6태그 1초 지연 없음. 설계 목표 5,000태그 × 1초는 합성 부하로 확산 단계 검증 |
| NFR-03 | 가용성 | 서비스 가용성 | M | 월 **99.5%**(SLO, [ops/02](../ops/02-sla-slo.md)) |
| NFR-04 | 복구성 | 장애 복구 | M | **MTTR ≤ 30분**, 장애대응 훈련에서 측정 |
| NFR-05 | 복구성 | 데이터 무손실 | M | 엣지 S&F 24h, 복구 후 `/api/historian/stats` `gapsOver5s` 기준선 대비 증가 0 |
| NFR-06 | 보안 | 인증·인가 | M | Keycloak OIDC(PKCE), 역할 5종, 게이트웨이 경로별 인가(spec §9) — 무권한 호출 401/403 |
| NFR-07 | 보안 | 취약점 게이트 | M | Trivy 이미지 HIGH/CRITICAL(수정 가능분) 0건, ZAP baseline High 0건 |
| NFR-08 | 보안 | OT/IT 영역 분리 | M | OT 영역은 MQTT로만 IT와 통신(NetworkPolicy), 예외(IT→OT 시연 쓰기)는 ADR-0011에 등재 |
| NFR-09 | 품질 | 코드 품질 | S | 커버리지 70%+, SonarQube Quality Gate 통과 |
| NFR-10 | 계약 | 인터페이스 준수 | M | Kafka 메시지 8종 JSON Schema 검증 통과, Schema Registry BACKWARD 호환 |
| NFR-11 | 사용성 | 국제화·모바일 | S | UI ko/en 전환, she-mobile PWA 오프라인 캐시 |
| NFR-12 | 성능 | 트윈 렌더링 | S | 60 fps(데스크톱 기준), 태그 반영 < 1 s |
| NFR-13 | 운영성 | 관측성 | S | 전 서비스 메트릭 스크레이프, SLO 대시보드 `plantax-slo` |
| NFR-14 | 라이선스 | 무료 라이선스 한도 준수 | M | HiveMQ ≤ 25 커넥션, Oracle Free 2 CPU/2 GB/12 GB, Confluent 단일 브로커, YOLO AGPL 공개 저장소 |
| NFR-15 | 자원 | 로컬 실행 | S | `core` 프로필 약 8 GB 메모리 내 기동(DESIGN §2.5) |
| NFR-16 | 신뢰성 | AI 폴백 | M | LLM·임베딩·ai-rag 장애 시에도 PTW 업무 지속(extractive·hash·template) |

## 3. 유스케이스

| UC | 이름 | 주 액터 | 관련 요구사항 | 화면 |
|---|---|---|---|---|
| UC-01 | 플랜트 종합 현황 모니터링 | 운전원 | FR-PRD-01, FR-DT-03/04 | UI-01, UI-02 |
| UC-02 | 설비 이상 확인 및 PDM WO 승인 | 정비원 | FR-AI-01~03, FR-AST-03/04 | UI-03, UI-04 |
| UC-03 | 작업허가 신청 | 정비원 | FR-SHE-01, FR-SHE-06 | UI-05, M-01 |
| UC-04 | 위험성평가 초안 검토·확정 | 안전관리자 | FR-SHE-02, FR-AI-07 | UI-05 |
| UC-05 | 가스측정 입력 | 정비원 | FR-SHE-03 | M-02 |
| UC-06 | LOTO 확인 | 정비원 | FR-SHE-04 | UI-05, M-01 |
| UC-07 | 허가 승인·반려 | 허가권자 | FR-SHE-05/06/07 | UI-05, M-01 |
| UC-08 | 가스 경보 대응 | 안전관리자 | FR-SHE-09 | UI-06 |
| UC-09 | PPE 위반 확인 | 안전관리자 | FR-SHE-10, FR-AI-08 | UI-06 |
| UC-10 | 품질 추정 확인 | 운전원 | FR-PRD-05/06, FR-AI-04 | UI-07 |
| UC-11 | 에너지 권고 검토 → MOC 신청 | 운전원·안전관리자 | FR-AI-05, FR-SHE-12 | UI-08 |
| UC-12 | 안전 AI 어시스턴트 질의 | 전 사용자 | FR-AI-06 | UI-09 |
| UC-13 | 3D 트윈 What-if | 운전원 | FR-DT-05 | UI-10 |
| UC-14 | 모델 운영·승격 | 관리자 | FR-AI-09/10 | UI-11 |
| UC-15 | QR 설비 조회 | 정비원 | FR-AST-01 | M-03 |

### 3.1 PTW 유스케이스 다이어그램

```mermaid
flowchart LR
  MT(["정비원 mt1<br/>MAINTAINER"])
  SM(["안전관리자 sm1<br/>SAFETY_MANAGER"])
  PA(["허가권자 pa1<br/>PERMIT_AUTHORITY"])
  RAG[["ai-rag<br/>(시스템 액터)"]]
  CAM[["Camunda 8<br/>(선택)"]]

  subgraph PTW["작업허가 시스템 (she-svc)"]
    UC03(("UC-03 허가 신청"))
    UC04(("UC-04 위험성평가 확정"))
    UC05(("UC-05 가스측정 입력"))
    UC06(("UC-06 LOTO 확인"))
    UC07(("UC-07 승인/반려"))
    UCS(("SIMOPS 충돌 검사"))
    UCG(("가스측정 게이트 검사"))
    UCD(("위험성평가 초안 생성"))
  end

  MT --> UC03
  MT --> UC05
  MT --> UC06
  SM --> UC04
  PA --> UC07
  UC03 -. include .-> UCS
  UC03 -. include .-> UCD
  UCD --> RAG
  UC05 -. include .-> UCG
  UC07 -. include .-> UCG
  UC07 -. include .-> UCS
  UC03 -.-> CAM
  UC07 -.-> CAM
```

### 3.2 UC-07 허가 승인 — 기본·예외 흐름

| 구분 | 흐름 |
|---|---|
| 사전조건 | 허가 상태 APPROVAL_PENDING, 허가권자 로그인 |
| 기본 흐름 | 1) UI-05/M-01에서 허가 선택 2) 위험성평가·가스측정·LOTO 확인 3) 승인 → `POST /approve` 200, 상태 APPROVED, `plant.event(PTW_STATUS)` |
| 예외 E1 | 최신 가스측정 FAIL 또는 2시간 경과 → 409 `GAS_TEST_REQUIRED`, 상태 GAS_TEST_PENDING 복귀, 승인 버튼 비활성 |
| 예외 E2 | 동일 설비 중첩 허가 → 409 `SIMOPS_CONFLICT`, 충돌 허가번호 표시 |
| 예외 E3 | 권한 없음 → 게이트웨이 403 |
| 사후조건 | `history`에 승인자·시각 기록, 감사 로그 사용자 = pa1 |
