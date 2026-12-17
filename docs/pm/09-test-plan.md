# 09. 테스트 계획서

> 가상 고객 PoC. 검증 단계 2027-03-08 ~ 03-12(W10), 단위·계약 테스트는 구축 기간 CI에서 상시 수행. 요구사항 추적은 [05-rtm.md](05-rtm.md).

## 1. 목적·범위

- 목적: 요구사항(FR 52건·NFR 16건)과 KPI(리드타임 ≥ 24h, MAPE ≤ 3%, 연료 3~5% 절감, PTW 게이트, p95 < 300 ms, 가용성·MTTR)를 객관적 증적으로 검증한다.
- 범위: `sim`, `edge`, `services`, `ai`, `web`, `infra` 전 모듈. 제외: 실 DCS/OPC UA 연결(파일럿 단계), 5,000태그 부하(NFR-02, 확산 단계).

## 2. 테스트 레벨·도구·책임

| 레벨 | 대상 | 도구 | 위치 | 수행 | 시점 |
|---|---|---|---|---|---|
| 단위 | 도메인 규칙·모델·인코더 | JUnit 5, xUnit v3, pytest 9, Vitest 5 | `services/*/src/test`, `edge/tests`, `ai/*/tests`, `sim/process-sim/tests`, `web/*/src/test` | 개발자 | 커밋마다(CI) |
| 통합 | DB·Kafka 연동, 서비스 API | Testcontainers 2.0(Oracle Free, Timescale, Kafka), FastAPI TestClient | 각 모듈 `src/test`/`tests` | 개발자 | PR마다 |
| 계약 | Kafka 메시지·REST | JSON Schema(`contracts/schemas`), Schema Registry 호환성 API, springdoc OpenAPI | 각 모듈 + CI | PL·QA | PR마다, W10 |
| 시스템 스모크 | compose 기동·연결 | `docker compose --profile core up`, 헬스·커넥터 상태 | [ops/03 Runbook §3](../ops/03-runbook.md) | QA | 매일(W7~), W10 |
| E2E(UI) | 콘솔 주요 흐름 | Playwright 1.66 | `web/console-web/e2e` | FE·QA | W10 |
| 성능 | 조회 API·PTW 흐름 | k6 | `tests/k6/api-load.js`, `tests/k6/ptw-flow.js` | QA | W10(03-09~10) |
| 보안 | 웹·API·이미지·인가 | ZAP baseline, Trivy, 인가 음성 테스트 | CI + 수동 | QA·아키텍트 | W10(03-09~10) |
| AI 모델 평가 | 6개 과제 모델 | pytest, MLflow, `ai/rag/eval/run_eval.py` | `ai/*/tests`, MLflow 실험 | AI 엔지니어 | W10(03-08~11) |
| UAT | DESIGN §9 E2E 시나리오 | 콘솔·모바일·Grafana | §5 | 현업 + PL | W10(03-11~12) |
| 운영 훈련 | 장애 주입·복구 | docker compose, Grafana | [ops/04](../ops/04-incident-drill-report.md) | PL·QA·고객 IT | W11(03-17) |

## 3. 레벨별 상세

### 3.1 단위 — 필수 케이스 예시

| 모듈 | 케이스 |
|---|---|
| she-svc | 가스측정 경계값: H2S 9.9/10.0 ppm, LEL 9.9/10.0 %, **HOT 0.9/1.0 %**(CR-001), O2 19.4/19.5/23.5/23.6 %; 승인 2시간 유효 경계; SIMOPS 중첩 시간 경계 |
| asset-svc | WO 허용·불허 전이 전수, 열린 PDM WO 존재 시 자동 생성 금지 |
| ai-anomaly | 심각도 규칙(score ≥ threshold, rulHours < 12, score ≥ 0.9), 발행 조건(변화 즉시·30초·NORMAL 복귀) |
| edge-collector | `seq` 0–255 순환, bdSeq, S&F 시간순 재전송·`historical:true`, 데드밴드 |
| process-sim | f(d), d=0.375에서 VIB ≈ 2.76, 가열로 η·CO·연료식, T95 식, Modbus ×10 스케일 |

### 3.2 통합·시스템 스모크

- Testcontainers로 Oracle Free·Timescale·Kafka를 띄워 저장소·소비자 검증.
- compose 스모크(자동 스크립트화): 모든 헬스 UP, `GET :8883/connectors?expand=status` 3개 커넥터 `RUNNING`(**ADR-0009 교훈: 커넥터 기동까지 확인**), Kafka 토픽 8개, `/api/historian/tags/latest` 값 갱신, `/api/historian/stats` 최근 10분 `gapsOver5s` 기준선 기록.

### 3.3 계약

- 각 생산자 테스트는 발행 메시지를 `contracts/schemas/{topic}.json`으로 검증, 각 소비자 테스트는 스키마 예제로 역직렬화.
- 스키마 변경 PR: Schema Registry `POST /compatibility/subjects/{topic}-value/versions/latest` → `is_compatible:true` 필수(BACKWARD).
- REST: springdoc `/v3/api-docs`와 spec §7 경로·상태코드 일치 점검, 오류 응답 `{"code","message","details"}` 형식.

### 3.4 성능 (k6)

| 스크립트 | 부하 | 합격 기준 |
|---|---|---|
| `api-load.js` | ramping 0→20→50 VU(3분), 조회 7종 + 시계열 | `http_req_failed` < 1%, 읽기 p95 < 300 ms, 시계열 p95 < 500 ms |
| `ptw-flow.js` | 1 VU 1회, 생성 → 확정 → FAIL → 승인 409 → PASS → LOTO → 승인 | `checks` rate == 1 |

- 실행: `docker run --rm -i --network host -v ${PWD}:/scripts grafana/k6:1.8.3 run /scripts/api-load.js` (tests/k6)
- 조건: `core`+`ai` 프로필, 시뮬레이터 정상 운전 10분 이후, Oracle 리소스 한도 상태 그대로(무료 라이선스 조건에서의 성능을 측정).

### 3.5 보안

| 항목 | 방법 | 합격 기준 |
|---|---|---|
| 컨테이너 이미지 | `trivy image --severity HIGH,CRITICAL --ignore-unfixed plantax/<svc>:dev` (전 이미지) | 수정 가능 HIGH/CRITICAL 0건(예외는 사유·만료일 기록) |
| 웹 | ZAP baseline `zap-baseline.py -t http://localhost:3000` / `:3002` | High 0건, Medium은 조치 계획 |
| API | ZAP API scan(게이트웨이 OpenAPI) | High 0건 |
| 인가 음성 | op1으로 `/approve` → 403, mt1으로 `/risk-assessment/confirm` → 403, 토큰 없이 POST → 401 | 기대 코드 100% |
| 개발 모드 잔존 | ADR-0011 표의 운영 전환 항목 점검 | 운영 values에 `start-dev`·`PLANTAX_AUTH=none`·데모 계정 0건(운영 전환 시) |

### 3.6 AI 모델 평가 (결과는 모델 평가서·`docs/ai` 모델 카드에 기록)

| 과제 | 데이터·방법 | 지표 | 합격 기준 |
|---|---|---|---|
| T1 이상탐지 | `pump-degradation` 48 sim h, SIM_SEED 42·7·2027 3회 + 정상 24 sim h | 리드타임(고장 시각 − 최초 WARNING의 `simClockH`), 정상 구간 오경보 | **리드타임 ≥ 24 sim h(3회 모두)**, 정상 구간 오경보 0건, Precision ≥ 0.9·Recall ≥ 0.8(d ≥ 0.375 구간 = 양성, 제안값) |
| T2 소프트센서 | 실험실 시료 ≥ 30건(120 sim h, 정상 + `bypass` 포함) | MAPE, R², 신뢰구간 포함률 | **MAPE ≤ 3%**, R² ≥ 0.9, 포함률 80~95% |
| T3 에너지 | 초기 O2 4.0 → 권고 적용(MOC 승인) 후 60 sim min 안정화 | 권고 O2, 실측 연료 감소율, CO | 권고 O2 2.0 ± 0.2, **연료 절감 3~5%**(이론 3.7%), CO ≤ 100 ppm |
| T4 RAG | `ai/rag/eval/qa.jsonl` 20문항, `run_eval.py --min-hit-rate 0.85` | hit rate@4, `grounded` 비율, 폴백 동작 | hit rate@4 ≥ 0.85, LLM 차단 시 `model:"extractive"` 응답 100% |
| T5 비전 | `/simulate` NO_HELMET·COMPLIANT 각 10회, 파인튜닝 가중치 존재 시 검증셋 | 위반 탐지 일치율, mAP50 | 시나리오 일치 100%, mAP50 ≥ 0.80(가중치 사용 시) |
| T6 트윈 | 브라우저 성능 패널 | fps, 태그 반영 지연 | 60 fps, < 1 s |

## 4. 테스트 환경·데이터

| 항목 | 값 |
|---|---|
| 환경 | 단일 PC Docker Desktop, compose 프로필 `core` + `ai`(+ `workflow`·`scada`·`ops` 시나리오별) |
| 재현성 | `SIM_SEED=42`(기본), `timeScale` 60(기본) / UAT-01~02는 600(1초 = 10 sim min) |
| 계정 | op1 / mt1 / sm1 / pa1 / admin1 (Keycloak `plantax` 렐름, 시연 전용 — ADR-0011) |
| 초기화 | `POST /api/sim/reset`, 볼륨 초기화는 Runbook §2.1(볼륨 삭제 주의 사항) |

## 5. UAT 시나리오 (DESIGN §9 시연 흐름)

| UAT | 단계 | 수행자 | 절차 | 기대 결과 | 요구사항 |
|---|---|---|---|---|---|
| UAT-01 | [설비] 열화 주입 | 운전원 op1 | `POST /api/sim/time-scale {"scale":600}` → `POST /api/sim/scenarios/pump-degradation {"durationSimHours":48}` | UI-02/UI-03에서 `P-101.VIB` 2.0 mm/s부터 상승 추세 | FR-DT-07, FR-DT-04 |
| UAT-02 | [AI] 이상 감지 → WO | 정비원 mt1 | UI-03에서 이상점수 확인 → UI-04 DRAFT WO 확인·SUBMIT | 고장 ≥ 24 sim h 전 WARNING, 기여 태그 VIB 1위, PDM WO 1건(P2) 자동 생성 | FR-AI-01~03, FR-AST-04 |
| UAT-03 | [SHE] PTW 신청·AI 초안 | mt1 → sm1 | M-01에서 HOT 작업 신청(WO 연결) → UI-05 위험성평가 초안 검토·확정 | RISK_ASSESSED, 출처 문서(SOP-HOT-001 등) 표시, 확정 후 GAS_TEST_PENDING | FR-SHE-01/02, FR-AI-07 |
| UAT-04 | [SHE] 가스 게이트·LOTO·승인 | mt1 → pa1 | M-02 H2S 15 ppm 입력 → pa1 승인 시도 → 재측정 0.5 ppm → LOTO 2점 → 승인. 추가: `gas-leak` GD-101 H2S peak 25 → UI-06 경보 | FAIL 기록·승인 409 `GAS_TEST_REQUIRED`·버튼 비활성 → PASS → APPROVED. 가스 경보 1차→2차 에스컬레이션 | FR-SHE-03~05/09, FR-DT-02 |
| UAT-05 | [비전] PPE 미착용 | sm1 | `POST /api/ai/vision/simulate {"cameraId":"CAM-01","zone":"P-101 정비구역","scenario":"NO_HELMET"}` | UI-06 위반 이벤트·스냅샷, 히트맵 카운트 +1 | FR-AI-08, FR-SHE-10 |
| UAT-06 | [생산] 바이패스 품질 영향 | op1 | `POST /api/sim/scenarios/bypass {"active":true}` | UI-07 T95 예측 약 +5 °C 상승, 신뢰구간·SHAP(TOP_TEMP 등) 표시, 실험실값과 비교 | FR-AI-04, FR-PRD-05/06 |
| UAT-07 | [에너지] O2 권고 적용 | op1 → sm1 | UI-08 권고 확인 → MOC(SETPOINT `H-101.O2_SP` 4.0→2.0) 신청 → sm1 승인 | 예상 절감 3.7%·약 559만 원/일 표시, 승인 후 `H-101.FUEL_FLOW` 감소·CO ≤ 100 | FR-AI-05, FR-SHE-12 |
| UAT-08 | [트윈] 3D 동기화 | op1 | UI-10에서 P-101 클릭, 알람 강조, O2 What-if 슬라이더 | 알람·상태가 콘솔과 1 s 이내 일치, 60 fps | FR-DT-05/06 |
| UAT-09 | [운영] 관측성·장애 주입 | admin1 + IT | Grafana `plantax-slo` 대시보드·트레이스 확인 → Kafka 중단·복구(ops/04 절차) | 알람 발화, 복구 후 재처리, `gapsOver5s` 기준선 대비 증가 0, MTTR ≤ 30분 | FR-OPS-01~03, NFR-04/05 |

## 6. 진입·종료 기준

| 레벨 | 진입 기준(Entry) | 종료 기준(Exit) |
|---|---|---|
| 단위·통합 | 코드 리뷰 승인 PR | 실패 0건, 커버리지 ≥ 70%, SonarQube QG 통과 |
| 계약 | 스키마·spec 베이스라인(G2) | 8개 토픽 스키마 검증 100%, 호환성 검사 통과 |
| 성능 | 코드 프리즈(G3, 03-05), 스모크 통과, Sev1·2 결함 0 | k6 임계값 전부 통과 |
| 보안 | 코드 프리즈, 전 이미지 빌드 | Trivy·ZAP 기준 충족, 인가 음성 테스트 100% |
| AI 평가 | M4 달성, MLflow 등록 모델 | §3.6 합격 기준 충족 또는 PM 승인 예외 |
| UAT | 통합·성능·보안 종료, UAT 참여자 지정(W06-D2) | UAT-01~09 합격, 잔여 결함 Sev3 이하 ≤ 5건, 고객 PM 서명(G4) |

## 7. 결함 관리

| 등급 | 정의 | 처리 기준 |
|---|---|---|
| Sev1 | 안전 게이트 우회(가스측정 미통과 승인 등), 데이터 유실, 전체 중단 | 즉시 수정, UAT 중단 |
| Sev2 | 핵심 기능 불가(WO 자동 생성 실패 등), KPI 미달 | 24시간 내 수정 |
| Sev3 | 우회 가능한 기능 오류, UI 오류 | 운영 이관 전 수정 또는 이관 목록 등재 |
| Sev4 | 문구·경미한 개선 | 백로그 |

- 결함은 Jira `Bug` 유형, 요구사항 ID 라벨 부착 → RTM 상태 갱신. 계약 불일치 원인 결함은 `contract` 라벨로 집계(ADR-0010 측정 지표).
