# 01. 운영 이관 체크리스트

> 가상 고객 "울산 ○○에너지 정유공장" PoC의 운영 인수(G5/M6, 2027-03-19) 체크리스트. 인계: 수행사 프로젝트팀 → 인수: 고객 IT 운영(1선)·수행사 운영지원(2선, 하자보수 3개월). 상태: ☐ 미완 / ☑ 완료 / N/A.

## 1. 인수인계 범위

| 구분 | 대상 |
|---|---|
| 애플리케이션 | process-sim, plant-sim-opcua, edge-collector, api-gateway, historian/production/asset/she/batch-svc, ai-anomaly/softsensor/energy/rag/vision, console-web, twin-web, she-mobile |
| 플랫폼 | HiveMQ, HiveMQ Edge, Confluent(kafka, schema-registry, connect), Oracle Free, TimescaleDB, Keycloak, Camunda, Ignition, Ollama, MLflow, Airflow, 관측성 스택 |
| 배포 | `infra/compose/compose.yaml`(프로필 core/ai/workflow/scada/ops), `infra/helm/plantax`, `infra/argocd/plantax-app.yaml` |
| 버전 기준 | [versions.md](../architecture/versions.md) (2026-12-17 고정) |

## 2. 문서 인계

| # | 항목 | 위치 | 확인자 | 상태 |
|---|---|---|---|---|
| D-01 | 설계서·인터페이스 명세(구속력 계약) | `docs/DESIGN.md`, `docs/architecture/interface-spec.md` | 고객 IT | ☐ |
| D-02 | C4 아키텍처(Structurizr) | `docs/architecture/c4/` | 고객 IT | ☐ |
| D-03 | ADR 12건 | `docs/adr/` | 고객 IT·OT보안 | ☐ |
| D-04 | 요구사항·RTM(최종 상태 반영) | `docs/pm/04`, `05` | 고객 PM | ☐ |
| D-05 | 테스트 결과서(통합·성능·보안·AI·UAT) | Confluence `PAX/검증` | 고객 PM | ☐ |
| D-06 | Runbook | [03-runbook.md](03-runbook.md) | 고객 IT 1선 | ☐ |
| D-07 | SLA/SLO | [02-sla-slo.md](02-sla-slo.md) | 고객 PM·IT | ☐ |
| D-08 | 장애대응 훈련 결과 | [04-incident-drill-report.md](04-incident-drill-report.md) | 고객 IT | ☐ |
| D-09 | 사용자 매뉴얼 | [05-user-manual.md](05-user-manual.md) | 현업 3팀 | ☐ |
| D-10 | 모델 카드·평가서 | `docs/ai/`, `ai/*/MODEL_CARD.md` | 고객 IT·현업 | ☐ |
| D-11 | 미해결 결함·이슈·리스크 목록 | Jira, [06-risk-register](../pm/06-risk-register.md) | 고객 PM | ☐ |

## 3. 교육

| # | 과정 | 대상 | 시간 | 일자 | 강사 | 이수 기준 | 상태 |
|---|---|---|---|---|---|---|---|
| E-01 | 운전원 화면(UI-01·02·07·08·10) | 운전팀 6명 | 2h | 03-16 | PL | 실습 체크리스트 100% | ☐ |
| E-02 | 정비원 화면·WO·모바일(UI-03·04, M-01~03) | 정비팀 4명 | 2h | 03-16 | PL | 실습 | ☐ |
| E-03 | 안전관리자·허가권자(UI-05·06·09, PTW 승인) | 안전팀 4명 | 2h | 03-17 | PL, AI 엔지니어 | PTW 전 과정 1회 수행 | ☐ |
| E-04 | 운영자: 기동·점검·장애 대응(Runbook) | 고객 IT 3명 | 4h | 03-18 | 아키텍트 | 훈련(03-17) 참관 + 재현 1회 | ☐ |
| E-05 | 모델 운영(MLflow 승격·롤백, 드리프트) | 고객 IT 2명 | 2h | 03-18 | AI 엔지니어 | 롤백 실습 1회 | ☐ |

## 4. 계정·권한

| # | 항목 | 기준 | 상태 |
|---|---|---|---|
| A-01 | Keycloak 역할 ↔ 조직 매핑 | OPERATOR=운전팀, MAINTAINER=정비팀, SAFETY_MANAGER=안전관리자, PERMIT_AUTHORITY=허가권자(지정 명단), ADMIN=IT 운영 2명 | ☐ |
| A-02 | 데모 계정 정리 | op1/mt1/sm1/pa1/admin1은 시연 환경에만 유지, 운영 환경 생성 금지(ADR-0011 #3) | ☐ |
| A-03 | 관리 콘솔 계정 | Keycloak admin, Ignition Gateway admin, Grafana admin, HiveMQ Control Center — 기본값(`admin/admin`, `plantax`) 변경, 담당자 지정 | ☐ |
| A-04 | 서비스 계정·비밀값 | Oracle 스키마 5개·Timescale 계정 비밀번호 교체, 보관 위치 지정 | ☐ |
| A-05 | 권한 검토 주기 | 분기 1회 허가권자 명단 재확인(안전팀) | ☐ |

## 5. 보안 (ADR-0011 운영 전환 항목)

| # | 항목 | 상태 |
|---|---|---|
| S-01 | OPC UA 자동 신뢰 해제, Basic256Sha256 SignAndEncrypt만 허용, 인증서 등록 절차 | ☐ |
| S-02 | Keycloak `start`(TLS·외부 DB), `plantax-cli` Direct Access Grants 비활성 | ☐ |
| S-03 | `PLANTAX_AUTH=none`·`authEnabled:false` 운영 차단 | ☐ |
| S-04 | MQTT TLS(8883)·Kafka SASL_SSL·DB TLS | ☐ |
| S-05 | IT → OT 쓰기(MOC SETPOINT 자동 반영, `/api/sim/**`) 비활성 | ☐ |
| S-06 | Grafana 익명 접근 해제 | ☐ |
| S-07 | 최종 Trivy·ZAP 결과 첨부, 예외 항목 만료일 | ☐ |

## 6. 모니터링

| # | 항목 | 기준 | 상태 |
|---|---|---|---|
| M-01 | Prometheus 스크레이프 | job `spring`·`python`·`edge` 대상 전부 `up==1` | ☐ |
| M-02 | 알람 규칙 5종 로드 | ServiceDown, ApiLatencyP95High, ApiErrorRateHigh, EdgeMqttDisconnected, EdgeBufferGrowing | ☐ |
| M-03 | 알람 수신 경로 | Alertmanager → 고객 IT 당직 메신저·SMS (운영 전환 시 구성) | ☐ |
| M-04 | 대시보드 | Grafana `plantax-slo`, Confluent Control Center, HiveMQ Control Center | ☐ |
| M-05 | 미계측 구성요소 보완 | Kafka·Connect·HiveMQ·Oracle·Timescale은 Prometheus 미수집 → exporter 추가 또는 수동 점검 항목으로 Runbook 일일 점검에 포함 | ☐ |

## 7. 백업·복구

| # | 대상 | 방법 | 주기·보관 | 복구 리허설 | 상태 |
|---|---|---|---|---|---|
| B-01 | Oracle(`oracle-data`) | Data Pump `expdp` 스키마 5개 | 일 1회, 14일 | 03-18 스키마 1개 복원 | ☐ |
| B-02 | TimescaleDB(`timescale-data`) | `pg_dump -Fc historian` | 일 1회, 7일 | 03-18 | ☐ |
| B-03 | MLflow(`mlflow-data`) | 볼륨 스냅샷(sqlite + artifacts) | 주 1회 + 모델 승격 시 | 롤백 실습(E-05) | ☐ |
| B-04 | 설정(Keycloak 렐름, Ignition 프로젝트, BPMN) | git(`infra/compose/keycloak`, `scada/ignition`, `bpmn/`) | 변경 시 | — | ☐ |
| B-05 | 엣지 버퍼(`edge-buffer`) | 백업 대상 아님(전송 후 삭제되는 휘발성 큐), 디스크 용량만 감시 | — | — | ☐ |
| B-06 | Kafka(`kafka-data`) | 백업하지 않음(7일 보존 이벤트, 원천은 Historian·Oracle) | — | — | ☐ |

## 8. 라이선스·만료 관리

| # | 제품 | 현재 라이선스 형태 | 제약 | 관리 방법 | 운영 전환 조치 | 상태 |
|---|---|---|---|---|---|---|
| L-01 | Ignition 8.3.11 | 트라이얼 모드 | **2시간마다 트라이얼 만료 → Gateway 웹에서 리셋 필요**, 운영 사용 불가 | 시연 전 Gateway(`:8088`) → 트라이얼 리셋, 잔여 40분 미만이면 리셋 후 시작 | 운영 라이선스(Perspective·Tag Historian 모듈) 구매 | ☐ |
| L-02 | HiveMQ Enterprise 4.58 | 무라이선스 평가 모드 | **동시 25 커넥션** | 커넥션 예산표(R-04) 유지, Control Center 확인 | Enterprise 라이선스 또는 HiveMQ Edge/CE 구조 재검토 | ☐ |
| L-03 | Confluent Platform 8.4.1 / Connect 7.9.11 + MQTT Connector 1.7.11 | Developer License | **단일 브로커만** 무기한, 상용 커넥터 포함 | 브로커 추가 금지, 분기별 커넥터 신규 릴리스 확인(ADR-0009 해제 조건) | Enterprise 구독(3브로커) | ☐ |
| L-04 | Oracle AI Database 26ai Free | Free | **2 CPU / 2 GB RAM / 12 GB 사용자 데이터** | 주간 사용량 점검(9 GB 경보), 감사 이력 90일 | 고객 보유 Oracle 라이선스로 이관 | ☐ |
| L-05 | Camunda 8.10 Self-Managed | 비운영 무료 | 개발·테스트 용도만 | 운영 환경 `PLANTAX_CAMUNDA_ENABLED=false`(로컬 상태기계) 또는 Enterprise | Enterprise 계약 여부 결정 | ☐ |
| L-06 | Ultralytics YOLO26 | AGPL-3.0 | 배포 시 소스 공개 의무 | 공개 저장소 유지 | Enterprise 라이선스 또는 대체 모델(R-15) | ☐ |
| L-07 | Grafana OSS / Keycloak / Ollama 모델 | AGPL / Apache 2.0 / 모델별 라이선스 | qwen3 모델 라이선스 조건 확인 | 버전 고정 | 조건 재확인 | ☐ |
| L-08 | GitHub Models(선택) | 개발용 무료 할당 | 할당량·외부 반출 | 운영 비활성(`LLM_PROVIDER=ollama`) | — | ☐ |

## 9. 잔여 항목·하자보수

| 항목 | 내용 |
|---|---|
| 하자보수 기간 | 2027-03-22 ~ 2027-06-21 (3개월), 수행사 2선 지원 평일 09~18시 |
| 운영 전 필수 잔여 | §5 보안 S-01~S-06, §8 운영 라이선스 — 파일럿 착수 전 완료 조건 |
| 미해결 결함 | Sev3 이하만 허용, 목록 첨부 |

## 10. 승인 서명

| 구분 | 소속·역할 | 성명 | 서명 | 일자 |
|---|---|---|---|---|
| 인계 | 수행사 PM | | | 2027-03-19 |
| 인계 | 수행사 PL | | | 2027-03-19 |
| 인수 | 고객 PM | | | 2027-03-19 |
| 인수 | 고객 IT 운영 책임자 | | | 2027-03-19 |
| 확인 | 고객 OT보안 담당 | | | 2027-03-19 |
| 확인 | 고객 안전팀장 | | | 2027-03-19 |
