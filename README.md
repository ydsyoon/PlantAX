# PlantAX — 정유·화학 플랜트 AI/DT 통합 플랫폼

[English](README.en.md)

가상의 울산 정유공장 상압증류(CDU) 공정을 대상으로 **현장 데이터 수집 → 이벤트 스트리밍 → 생산·설비·안전환경(SHE) 업무 시스템 → AI/DT 서비스 → 운영콘솔·3D 트윈·모바일**까지 한 저장소에 구현한 포트폴리오다. 에너지·화학 제조 현장의 AI/DT 과제를 제안 → 구축 → 운영전환까지 수행하는 데 필요한 역량을 코드와 문서로 보여주는 것을 목표로 했다.

> 고객사·데이터·사고사례·안전문서는 모두 가상이다. 실제 공정·기업 데이터는 사용하지 않았다.

https://github.com/user-attachments/assets/96f0a8cd-d84c-4344-a179-a3b557f477f6

<sub>3D 디지털트윈 「설비 투어」 30초 ([MP4 원본](docs/media/twin-tour.mp4)). 공정 전경 → 상압탑 C-101 → 가열로 H-101 → 원유 이송펌프 P-101 → 가스감지기 GD-101 → 전경 순으로 카메라가 부드럽게 이동하며 각 설비를 선회한다. 설비마다 실시간 태그·이상감지 기여도·진행 중 작업오더/작업허가 패널이 열리고, P-101 펌프 열화 경고(진동·베어링 온도 이탈)가 함께 보인다.</sub>

## 역량 ↔ 증빙

| 역량 | 증빙 위치 |
|---|---|
| Application 개발 (**JavaScript, Spring Boot**) | `services/` Spring Boot 4.2 MSA 6종, `web/` React·TypeScript 3종, `tests/k6/`, `scada/node-red/` |
| **분석·설계** | [설계서](docs/DESIGN.md), [인터페이스 명세](docs/architecture/interface-spec.md), [C4](docs/architecture/c4/), [ADR 12건](docs/adr/), [요구사항](docs/pm/04-requirements.md) |
| AI/DT **PM·PL·사업관리** | [제안서·ROI](docs/pm/01-proposal-summary.md), [WBS·일정](docs/pm/03-wbs-schedule.md), [RTM](docs/pm/05-rtm.md), [리스크](docs/pm/06-risk-register.md), [RACI](docs/pm/07-stakeholder-raci.md), [주간보고](docs/pm/08-weekly-report-W06.md) |
| 제조 **생산·설비·SHE** 시스템 | production-svc(물질수지·소프트센서), asset-svc(ISO 14224·WO·예지보전), she-svc(PTW·가스·LOTO·SIMOPS·MOC, Camunda 8 BPMN) |
| AI/DT 인사이트·사업 수행 | 이상탐지·RUL, 품질 소프트센서, 가열로 에너지 최적화, 안전문서 RAG, PPE 비전, 웹 디지털트윈, MLOps |
| 제안 → 구축 → **운영전환** | [운영 이관 체크리스트](docs/ops/01-transition-checklist.md), [SLA/SLO](docs/ops/02-sla-slo.md), [Runbook](docs/ops/03-runbook.md), [장애훈련 실측 보고서](docs/ops/04-incident-drill-report.md) |
| 다언어 **Java, C#, Python, React** | Java 25 / C# 15·.NET 11 / Python 3.14 / React 19.3 — 모두 핵심 기능 담당 |
| 글로벌 커뮤니케이션 (**외국어**) | README 국/영문, UI ko/en i18n |

## 화면

실제 스택(`core`·`ai`·`workflow` 프로필)을 띄우고 P-101 펌프 열화 시나리오를 진행한 상태에서 캡처했다(운전원 `op1` 로그인, 1600×900).

### 운영콘솔 (React 19 · TypeScript · ECharts)

| | |
|---|---|
| [![플랜트 종합 현황](docs/media/console-overview.png)](docs/media/console-overview.png)<br>**UI-01 플랜트 종합 현황** — 처리량·수율·물질수지·에너지·안전 KPI, 실시간(STOMP) 알람 타임라인 | [![공정 P&ID](docs/media/console-pid.png)](docs/media/console-pid.png)<br>**UI-02 공정 P&ID** — 원유 → P-101 → H-101 → C-101 흐름과 실시간 태그 |
| [![설비 건전성](docs/media/console-assets.png)](docs/media/console-assets.png)<br>**UI-03 설비 건전성** — LSTM-AE 이상점수, 기여 태그, 잔존수명(RUL), 예지보전 WO 생성 | [![작업오더](docs/media/console-work-orders.png)](docs/media/console-work-orders.png)<br>**UI-04 작업오더** — 이상감지가 자동 생성한 PdM 작업오더 칸반 |
| [![작업허가](docs/media/console-permit.png)](docs/media/console-permit.png)<br>**UI-05 작업허가(PTW)** — Camunda 8 BPMN 단계, 로컬 LLM(qwen3) 위험성평가 초안과 근거 문서 | [![가스·PPE](docs/media/console-gas-ppe.png)](docs/media/console-gas-ppe.png)<br>**UI-06 가스·PPE 관제** — Modbus 가스감지기 배치도, YOLO26 PPE 위반 스냅샷 |
| [![소프트센서](docs/media/console-softsensor.png)](docs/media/console-softsensor.png)<br>**UI-07 소프트센서** — 나프타 T95 실시간 추정(LightGBM + 분위수 신뢰구간) vs 실험실값, SHAP | [![에너지 최적화](docs/media/console-energy.png)](docs/media/console-energy.png)<br>**UI-08 에너지 최적화** — 가열로 O₂ 권장값(Pyomo·HiGHS), What-if, MOC 요청 |
| [![안전 AI 어시스턴트](docs/media/console-assistant.png)](docs/media/console-assistant.png)<br>**UI-09 안전 AI 어시스턴트** — Oracle 26ai 벡터 검색 RAG, 근거 하이라이트, 스트리밍 답변 | [![AI 모델 운영](docs/media/console-model-ops.png)](docs/media/console-model-ops.png)<br>**UI-11 AI 모델 운영** — 모델 버전·성능 지표, Kafka 연결 상태, 드리프트 |

### 3D 디지털트윈 (React Three Fiber · glTF)

| | |
|---|---|
| [![트윈 전체](docs/media/twin-overview.png)](docs/media/twin-overview.png)<br>**전체 뷰** — 설비별 실시간 태그 라벨, 가열로 O₂ What-if(최적화 API), 펌프 열화 진행·RUL | [![P-101 상세](docs/media/twin-p101.png)](docs/media/twin-p101.png)<br>**P-101 포커스** — 경고 색상, 이상감지 기여 태그, 진행 중 작업오더·작업허가, 콘솔 연계 |

## 아키텍처

```mermaid
flowchart LR
  subgraph OT["L0~L2 OT (시뮬레이션)"]
    SIM["process-sim<br/>Python"] -- gRPC --> OPC["plant-sim-opcua<br/>C# OPC UA"]
    SIM -- Modbus TCP --> HE["HiveMQ Edge"]
    OPC --> EDGE["edge-collector<br/>C# Sparkplug B·S&F"]
    OPC --> IGN["Ignition 8.3<br/>SCADA HMI"]
  end
  subgraph DMZ["L3.5 DMZ"]
    MQ["HiveMQ Enterprise"]
  end
  subgraph IT["L4 IT"]
    CON["Confluent Connect<br/>MQTT Source"] --> K["Confluent Kafka<br/>+ Schema Registry"]
    K --> HIST["historian-svc"] --> TS[("TimescaleDB")]
    K --> DOM["production / asset / she-svc"] --> ORA[("Oracle 26ai Free")]
    K --> AI["ai-anomaly · softsensor"]
    DOM <--> CAM["Camunda 8.10"]
    DOM --> RAG["ai-rag (LangGraph)"] --> ORA
    GW["api-gateway"] --> HIST & DOM & AI & RAG
  end
  EDGE --> MQ
  HE --> MQ
  MQ --> CON
  UI["console-web · twin-web · she-mobile"] --> GW
  GW -. OIDC .-> KC["Keycloak"]
```

## 기술 스택 (2026-12 최신 호환 버전, 무료 버전·무료 개발 라이선스)

| 영역 | 도구 |
|---|---|
| 언어·프레임워크 | Java 25 · Spring Boot 4.2.0 · Spring Cloud 2026.0 / C# 15 · .NET 11 / Python 3.14 · FastAPI / React 19.3 · TypeScript 7.0 · Vite 8.4 · Three.js |
| 산업 프로토콜 | OPC UA (OPC Foundation .NET 2.0), Modbus TCP, MQTT 5 + Sparkplug B, gRPC |
| 상용 도구 무료 개발 라이선스 | Ignition 8.3 (트라이얼), HiveMQ Enterprise (평가 모드), Confluent Platform 8.4 (Developer), Oracle AI Database 26ai Free, Camunda 8.10 Self-Managed |
| 오픈소스 | HiveMQ Edge, TimescaleDB, Keycloak, MLflow, Airflow, Ollama, Ultralytics YOLO26, OpenTelemetry·Prometheus·Grafana·Loki·Tempo, k3s·Helm·Argo CD |
| 품질·보안 | JUnit·Testcontainers, xUnit v3, pytest, Vitest, Playwright, k6, Trivy, OWASP ZAP, SonarQube Cloud |

정확한 버전과 실측 호환성 결정(예: MQTT 커넥터 때문에 Connect 워커만 7.9.11)은 [versions.md](docs/architecture/versions.md).

## 빠른 시작

요구: Docker Desktop (메모리 12 GB 이상 권장).

```powershell
cd infra/compose
docker compose --profile core up -d --build
```

| 프로필 | 추가 서비스 | 접속 |
|---|---|---|
| `core` | 시뮬레이터·엣지·HiveMQ·Confluent·Oracle·Timescale·Keycloak·Spring 6종·웹 3종 | 콘솔 http://localhost:3000, 트윈 :3001, 모바일 :3002 |
| `ai` | AI 5종, MLflow, Ollama, Airflow | MLflow :5000, Airflow :8280 |
| `workflow` | Camunda 8.10 (she-svc에 `PLANTAX_CAMUNDA_ENABLED=true`) | Operate :8090 (demo/demo) |
| `scada` | Ignition 8.3 (Perspective HMI, 설정 코드화), Node-RED | HMI http://localhost:8088/data/perspective/client/PlantAX_HMI, Node-RED :1880 |
| `ops` | OTel Collector, Prometheus, Grafana, Loki, Tempo | Grafana :3300 |

시연 계정(비밀번호 = 아이디): `op1` 운전원, `mt1` 정비원, `sm1` 안전관리자, `pa1` 허가권자, `admin1` 관리자.

시연 시나리오 자동 검증(설계서 §9):

```powershell
py -3.14 scripts/demo_e2e.py
```

## 검증 결과 (2026-12-17, 로컬 실측)

| 항목 | 결과 |
|---|---|
| 자동 테스트 | Java 234 · C# 49 · Python 200+ · 웹 129 단위 + Playwright 16 — 전부 통과 |
| 데이터 파이프라인 | OPC UA 25 + Modbus 6 태그, 1초 주기 → TimescaleDB, `gapsOver5s` 0 |
| 장애 훈련 B (MQTT 브로커 60초 정지) | 엣지 1,574행 버퍼 → 시간순 재전송, 데이터 손실 0 |
| 장애 훈련 A (Kafka 60초 정지) | 태그 전량 백필, Connect 워커 정지 결함 발견 → 헬스체크 보강 ([보고서](docs/ops/04-incident-drill-report.md)) |
| 이상탐지 | 고장 24.7 sim h 전 WARNING (목표 ≥ 24h), RUL 26 h, 기여 태그 P-101.VIB → 예지보전 WO 자동 생성 |
| 소프트센서 | MAPE 0.22% (목표 ≤ 3%), R² 0.97 |
| 에너지 최적화 | O2 4.0→2.0%, 연료 3.7% 절감, 일 474.5만 원·CO2 23.0 t → MOC 승인 후 설정값 반영 |
| RAG | 20문항 hit@4 1.00, MRR 0.95, 출처 검증 grounded 1.00 |
| Helm | 44개 매니페스트 kubeconform 통과 |
| 시연 시나리오 E2E (`scripts/demo_e2e.py`) | 11/11 단계 통과 (Camunda 8 BPMN 인스턴스 COMPLETED, 위험성평가 초안 qwen3:1.7b + Oracle 벡터 검색) — 이상탐지→WO, PTW AI 초안→가스 FAIL 409→PASS·LOTO 승인, PPE→SHE, 바이패스→T95 +4.5 °C, 작업 개시·종료, MOC→설정값, 이벤트 동기화 |

## 문서

- 설계: [DESIGN.md](docs/DESIGN.md) · [interface-spec.md](docs/architecture/interface-spec.md) · [versions.md](docs/architecture/versions.md) · [ADR](docs/adr/README.md) · [C4](docs/architecture/c4/README.md)
- PM: [docs/pm](docs/pm/) · 운영전환: [docs/ops](docs/ops/)
- 컴포넌트별 README: `sim/process-sim`, `edge`, `services/*`, `ai/*`, `web/*`, `scada/*`, `infra/argocd`
