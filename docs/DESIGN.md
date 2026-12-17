# PlantAX — 정유·화학 플랜트 AI/DT 통합 플랫폼 포트폴리오 설계서

> 대상 영역: 에너지·화학 제조(정유 상압증류) 플랜트의 AI/DT 과제 수행 및 시스템 운영 (가상 울산 공장)
> 산출물 범위: 설계 + **전 계층 구현**(Java·C#·Python·TypeScript, 실행 가능한 Docker Compose·Helm, CI). 업계 최고 도구의 **무료 버전 또는 무료 개발 라이선스**를 사용하고, 서로 호환되는 최신 버전으로 맞춤.
>
> 구현 기준 문서: [인터페이스 명세](architecture/interface-spec.md)(구속력 있는 계약), [버전 고정표](architecture/versions.md)(실측 호환성 결정 포함), [ADR](adr/README.md), [C4 모델](architecture/c4/workspace.dsl), [PM 산출물](pm/), [운영전환 문서](ops/).

---

## 0. 요구 기술·역량 분석

| 구분 | 요구 역량 | 포트폴리오 반영 방식 |
|---|---|---|
| 핵심 | Application 개발 (**JavaScript, Spring Boot**) | Spring Boot 4.2 백엔드 MSA + JavaScript/TypeScript 프런트·3D 트윈·부하테스트 |
| 핵심 | **분석·설계** 역량 | 요구사항 정의서, 유스케이스, C4 아키텍처, ERD, API 명세, ADR, 화면설계 |
| 핵심 | AI/DT 프로젝트 수행, **PM·PL·사업관리** | 제안서 → WBS → 일정·리스크·이슈 관리 → 운영전환까지 PM 산출물 일체 |
| 핵심 | 제조 **생산·설비·안전환경(SHE)** 시스템 | 생산관리, 설비관리(EAM/예지보전), SHE(작업허가·가스감지·PSM) 3대 도메인 |
| 핵심 | AI/DT 인사이트·사업 수행 | 이상탐지, 소프트센서, 에너지 최적화, 안전문서 RAG, PPE 비전, 웹 디지털트윈 |
| 확장 | AI/DT **기획** 및 사업 수행 | 과제 발굴 캔버스, ROI 산정, PoC → 확산 로드맵 |
| 확장 | 정유·석유화학 도메인 | 정유(CDU 상압증류)·석유화학 공정을 가상 플랜트로 모델링 |
| 확장 | **Java, C#, Python, React** | Java(Spring), C#(.NET 엣지 수집기·OPC UA 시뮬레이터), Python(AI·데이터), React(운영콘솔) |
| 확장 | PM + 분석·설계 겸임 | 1인 PM/PL/아키텍트 역할 분리된 문서 체계 |
| 확장 | **외국어** 글로벌 커뮤니케이션 | README·설계서 국/영문, React UI i18n(ko/en) |
| 업무 | 제안 → 구축 → **운영전환** | 운영 이관 체크리스트, SLA/SLO, Runbook, 장애 대응 시나리오 |

### 기술 사용 매트릭스 (모든 기술이 최소 1개 이상의 핵심 기능을 담당)

| 기술 | 담당 모듈 | 핵심 역할 |
|---|---|---|
| **Java 25 + Spring Boot 4.2** | api-gateway, historian-svc, production-svc, asset-svc, she-svc, batch-svc | 도메인 API, 시계열 적재·실시간 STOMP, 워크플로(Camunda 8), 배치, 보안 |
| **JavaScript / TypeScript** | console-web, twin-web(Three.js), k6 시나리오, Node-RED 플로우 | UI, 3D 트윈, 부하테스트, 현장 연계 프로토타입 |
| **React 19.3** | console-web (운영콘솔), twin-web (3D 트윈), she-mobile (PWA) | 대시보드, 웹 디지털트윈, 작업허가 모바일 결재 |
| **C# 15 / .NET 11** | edge-collector, plant-sim-opcua | OPC UA/Modbus 수집 → MQTT 발행, 가상 플랜트 OPC UA 서버 |
| **Python 3.14** | ai-anomaly, ai-softsensor, ai-energy, ai-rag, ai-vision, process-sim | ML/LLM 서비스(FastAPI), 공정 시뮬레이터 |

---

## 1. 프로젝트 개요

### 1.1 배경 (가상 고객사 시나리오)
- 가상 고객: **울산 ○○에너지 정유공장** — CDU(상압증류), 열교환기 트레인, 가열로, 펌프·압축기 다수.
- Pain Point
  1. 회전기기(펌프·압축기) 돌발 고장 → 비계획 정지 손실
  2. 제품 품질(나프타 증류점 등) 분석이 실험실 기반(4~8시간 지연)
  3. 가열로 연료 과다 사용(에너지 비용·탄소배출)
  4. 작업허가(PTW)·가스측정·SOP가 종이/분산 시스템 → 안전사고 위험
  5. 현장 PPE(안전모·보호구) 미착용 감시 인력 한계

### 1.2 목표 (KPI)
| 영역 | KPI | 목표(시뮬레이션 기준) |
|---|---|---|
| 설비 | 고장 사전 탐지 리드타임 | ≥ 24시간 |
| 생산 | 소프트센서 예측 오차(MAPE) | ≤ 3% |
| 에너지 | 가열로 연료 원단위 | 3~5% 절감 |
| SHE | 작업허가 처리시간 | 60% 단축, 가스측정 누락 0건 |
| 운영 | 서비스 가용성 / MTTR | 99.5% / 30분 이내 |

### 1.3 기존 포트폴리오와의 관계
| | SmartFactory (기존) | **PlantAX (신규)** |
|---|---|---|
| 산업 | 자동차 조립 (이산제조) | 정유·화학 (연속공정) |
| 데이터 | RFID/UWB, PLC Modbus | OPC UA, 시계열 Historian, MQTT Sparkplug B |
| 트윈 | Unity 3D | 웹 3D (React Three Fiber) |
| 초점 | 생산·위치추적 | **AI/DT 과제 + 설비·SHE + PM 사업관리** |

---

## 2. 사용 도구 및 버전 (2026-12 기준)

### 2.0 선정 원칙
1. 영역마다 **업계 최고 수준 기업·프로젝트가 실제로 쓰는 도구**를 먼저 고른다(상용·오픈소스 구분 없음).
2. 그 도구의 **무료 버전**(Free/Community/오픈소스) 또는 **무료 개발 라이선스**(Developer/Trial/Evaluation)를 사용한다.
3. 업계 1위 도구에 무료로 쓸 수 있는 형태가 전혀 없으면, 무료로 쓸 수 있는 차순위 업계 표준 도구로 대체하고 근거를 2.6에 남긴다.
4. 각 도구는 **최신 안정 버전**을 쓰되, 도구 간 호환성이 깨지면 호환되는 가장 최신 버전으로 맞춘다(2.1 "호환성 판단" 열).
5. 무료 라이선스의 제약(브로커 수·커넥션 수·리소스 한도)은 로컬 시연 규모에 맞게 설계하고 README에 명시한다.

### 2.1 런타임·프레임워크 버전 매트릭스
| 구분 | 버전 | 호환성 판단 |
|---|---|---|
| Java | **Temurin JDK 25 LTS** | Java 27이 최신이지만 Spring Boot 4.2·Camunda 8.10·HiveMQ Edge·Gradle 생태계 기준선이 25 LTS |
| Spring Boot | **4.2.0** (Spring Framework 7) | Camunda 8.10 `camunda-spring-boot-starter`가 Boot 4.1/4.2 공식 지원 |
| Spring Cloud | Boot 4.2 호환 최신 릴리스 트레인 | Gateway·OpenFeign 등 |
| 빌드 | Gradle 9.x Wrapper (Kotlin DSL) | Java 25 지원 |
| .NET / C# | **.NET 11 SDK / C# 15** | .NET 10 LTS와 지원 종료일이 같음(2028-11) → 최신 채택, OPC UA .NET Standard 패키지 호환 |
| Python | **3.14** | 3.15가 최신이지만 Windows용 torchvision·Ultralytics·Airflow 휠 지원 확인 전까지 3.14 기준. 전부 지원되면 3.15로 상향 |
| Node.js | **26 LTS** | |
| React | **19.3.x** | React 20 미출시 |
| TypeScript | **7.0.2** (네이티브 컴파일러, 타입 검사) + 6.0.3 (ESLint 전용) | typescript-eslint 8.76이 TS < 6.1만 지원 → 타입 검사는 TS 7, 린트만 TS 6으로 분리 |
| Vite | **8.4.x** | React 19.3·Node 26 호환 |
| 3D | Three.js 최신 + React Three Fiber (React 19 호환 계열) | |
| PyTorch | 2.15 | Python 3.14/3.15 지원 |
| 테스트 | JUnit (Boot 4.2 관리 버전), Testcontainers, xUnit v3, pytest, Playwright, k6 최신 | |

### 2.2 업계 최고 상용 도구의 무료 개발 라이선스 (핵심 플랫폼)
| 영역 | 도구 · 버전 | 무료 개발 조건 | 이 프로젝트에서의 역할 |
|---|---|---|---|
| SCADA/HMI·Historian | **Inductive Automation Ignition 8.3.11** | 트라이얼 모드로 개발·테스트 무기한 무료(2시간마다 리셋) | L2 운전원 HMI(Perspective), OPC UA 클라이언트, 공정 알람, Historian. 8.3의 파일 기반 설정을 git으로 관리 |
| MQTT 브로커 | **HiveMQ Enterprise MQTT Broker** (최신) | 라이선스 없이 25 커넥션 평가 모드 | OT/IT DMZ 브로커, Sparkplug B |
| 엣지 프로토콜 변환 | **HiveMQ Edge 2026.x** (Apache 2.0) | 오픈소스 | 가스감지기 Modbus TCP → MQTT |
| 이벤트 스트리밍 | **Confluent Platform 8.4.1** (KRaft) | Developer License: 단일 브로커 무기한, Schema Registry·상용 커넥터 포함 | Kafka, MQTT Source Connector 1.7.11, Schema Registry. Connect 워커만 7.9.11(커넥터 라이선스 라이브러리가 Kafka 4.x 미호환 — [ADR-0009](adr/0009-kafka-connect-worker-7-9.md)) |
| RDBMS + 벡터 | **Oracle AI Database 26ai Free** | 2 CPU / 2 GB RAM / 12 GB 데이터 | 생산·설비·SHE 트랜잭션, AI Vector Search(RAG) |
| 워크플로 | **Camunda 8.10 Self-Managed** (Camunda 8 Run / Docker Compose) | 비운영(개발·테스트) 무료 | PTW·MOC BPMN (Zeebe) |
| LLM | **Ollama** + 오픈 웨이트 모델(gpt-oss / Qwen 계열) 기본, **GitHub Models** 무료 개발 할당은 선택 프로바이더 | 로컬 무료 / 개발용 무료 할당 | 안전문서 RAG, 위험성평가 초안 |
| 코드 품질 | **SonarQube Cloud Free**(공개 저장소) / SonarQube Community Build | 무료 | Quality Gate |

### 2.3 업계 표준 오픈소스·무료 버전
| 영역 | 도구 |
|---|---|
| 시계열 Historian(IT) | PostgreSQL 18 + TimescaleDB Community |
| 인증 | Keycloak 26.x (OIDC, RBAC) |
| ML 운영 | MLflow 3.x, Apache Airflow 3.x |
| 비전 | Ultralytics **YOLO26** (AGPL, 공개 저장소로 준수), Label Studio Community |
| 관측성 | OpenTelemetry Collector, Prometheus 3, Grafana OSS, Loki, Tempo |
| 보안 | Trivy, ZAP, Snyk Free (의존성·컨테이너 취약점, 무료 플랜) |
| 컨테이너 | Docker Desktop(개인 무료), k3d, Helm, Argo CD |
| CI | GitHub Actions |

### 2.4 개발·PM 도구
| 용도 | 도구 (무료 플랜/에디션) |
|---|---|
| Java/Spring | IntelliJ IDEA (무료 티어) |
| C#/.NET | Visual Studio 2026 Community / JetBrains Rider (비상업 무료) |
| Python/AI | PyCharm (무료 티어), JupyterLab |
| JS/React | VS Code |
| SCADA 화면 | Ignition Designer |
| BPMN | Camunda Desktop Modeler 5.x |
| OPC UA 검증 | Unified Automation UaExpert (무료) |
| MQTT 검증 | MQTT Explorer, HiveMQ MQTT CLI |
| DB | Oracle SQL Developer, DBeaver Community |
| API | Postman Free, Swagger Editor (OpenAPI 3.1) |
| 일정·이슈·문서 | Jira Free, Confluence Free (10명 이하) |
| 화면설계 | Figma Free |
| 다이어그램 | draw.io, Structurizr Lite(C4), Mermaid, ERDCloud |
| AI 코딩 보조 | GitHub Copilot Free |

### 2.5 로컬 실행 리소스 설계
무료 개발 라이선스 한도와 PC 메모리를 고려해 Docker Compose를 프로필로 나눈다.
| 프로필 | 포함 | 예상 메모리 |
|---|---|---|
| `core` | 시뮬레이터, 엣지, HiveMQ, Confluent(단일 브로커), Oracle Free, TimescaleDB, Keycloak, Spring 서비스, 콘솔 | 약 8 GB |
| `scada` | Ignition | +1.5 GB |
| `workflow` | Camunda 8 | +2~3 GB |
| `ai` | AI 서비스, MLflow, Ollama | +4 GB 이상 |
| `ops` | Prometheus, Grafana, Loki, Tempo, OTel | +1.5 GB |

### 2.6 무료로 쓸 수 없는 업계 1위 도구와 대체 근거
| 영역 | 업계 1위(정유·화학) | 무료 사용 가능 여부 | 대체 도구 | 근거 |
|---|---|---|---|---|
| 공정 Historian | AVEVA PI System | 무료판·무료 개발 라이선스 없음 | Ignition Historian(L2) + TimescaleDB(L4) | Ignition은 트라이얼로 무기한 개발 가능, SQL 기반이라 분석 연계 용이 |
| DCS/SCADA | Honeywell Experion, Yokogawa CENTUM, AVEVA | 없음 | Ignition 8.3 | 업계 상위 SCADA/MES 플랫폼 중 유일하게 무기한 무료 개발 가능 |
| 공정 시뮬레이션 | AspenTech HYSYS | 학술용 외 없음 | Python 물리모델 + DWSIM(오픈소스, 모델 검증용) | DWSIM은 CAPE-OPEN 호환 오픈소스 공정모사기 |
| 예지보전 APM | Aspen Mtell, AVEVA PI Asset Analytics | 없음 | PyTorch + MLflow 자체 모델 | 모델·설명가능성(SHAP)을 직접 보여 주는 포트폴리오 목적에 부합 |
| 상용 LLM | OpenAI·Anthropic API | 유료 | GitHub Models(무료 개발 할당) + Ollama 로컬 모델 | 개발은 무료 할당, 고객사 보안 가정 시 로컬 모델 |
| 3D 디지털트윈 | NVIDIA Omniverse | 개인 개발자 무료 | Three.js / React Three Fiber | Omniverse는 고사양 GPU 필요, 웹 배포·접근성을 위해 Three.js 채택(ADR 6) |

---

## 3. 시스템 아키텍처

### 3.1 Purdue 모델 기반 계층 (IEC 62443 영역 분리)

```mermaid
flowchart TB
  subgraph L0_1["L0~L1 현장/제어 (시뮬레이션)"]
    PS["process-sim (Python)<br/>CDU·가열로·펌프 물리모델"]
    GAS["가스감지기 시뮬레이터<br/>(Modbus TCP)"]
    OPC["plant-sim-opcua (C#)<br/>OPC UA Server"]
    CCTV["CCTV 영상 샘플 (합성 프레임)"]
    PS --> OPC
  end
  subgraph L2_3["L2~L3 엣지/운영 (OT)"]
    EDGE["edge-collector (C# .NET 11)<br/>OPC UA 구독 → Sparkplug B"]
    HE["HiveMQ Edge<br/>Modbus → MQTT"]
    IGN["Ignition 8.3<br/>SCADA HMI·Historian"]
    VIS["ai-vision (Python)<br/>YOLO PPE 탐지"]
  end
  subgraph DMZ["L3.5 IT/OT DMZ"]
    MQTT["HiveMQ Enterprise Broker"]
    BR["Confluent MQTT Source Connector"]
  end
  subgraph L4["L4 IT 플랫폼 (k3s)"]
    KAFKA["Confluent Platform (Kafka + Schema Registry)"]
    GW["api-gateway (Spring Cloud Gateway)"]
    PROD["production-svc (Spring Boot)"]
    ASSET["asset-svc (Spring Boot)"]
    SHE["she-svc (Spring Boot)"]
    CMD["Camunda 8.10 (Zeebe)"]
    HIST["historian-svc (Spring Boot)<br/>STOMP /ws"]
    BATCH["batch-svc (Spring Batch)"]
    AIA["ai-anomaly (FastAPI)"]
    AIS["ai-softsensor (FastAPI)"]
    AIE["ai-energy (FastAPI)"]
    RAG["ai-rag (FastAPI + LangGraph + Ollama)"]
    ORA[("Oracle AI Database 26ai Free<br/>트랜잭션 + Vector Search")]
    TSDB[("PostgreSQL 18 + TimescaleDB")]
    KC["Keycloak"]
    MLF["MLflow / Airflow"]
  end
  subgraph UI["사용자"]
    CON["console-web (React + TS)"]
    TWIN["twin-web (React Three Fiber)"]
    MOB["she-mobile (React PWA)"]
  end
  OPC --> EDGE --> MQTT --> BR --> KAFKA
  OPC --> IGN
  GAS --> HE --> MQTT
  SHE <--> CMD
  CCTV --> VIS --> MQTT
  KAFKA --> HIST & PROD & ASSET & SHE & AIA & AIS
  PROD & ASSET & SHE --> ORA
  HIST --> TSDB
  AIA & AIS & AIE --> MLF
  RAG --> ORA
  CON & TWIN & MOB --> GW --> HIST & PROD & ASSET & SHE & RAG & AIE
  GW -.OIDC.-> KC
```

### 3.2 컨테이너(서비스) 목록

| 서비스 | 언어/프레임워크 | 책임 | 주요 인터페이스 |
|---|---|---|---|
| process-sim | Python (NumPy, SciPy) | CDU 물질·열수지, 펌프 진동 열화, 가스 누출 이벤트 시뮬레이션 | 내부 gRPC → OPC UA 서버 |
| plant-sim-opcua | C# (.NET 11, OPC Foundation UA .NET Standard) | ISA-95 계층 주소공간(Site/Area/Unit/Equipment) 노출 | OPC UA (opc.tcp) |
| edge-collector | C# (.NET 11 Worker Service, MQTTnet) | 태그 구독, 데드밴드/S&F 버퍼, Sparkplug B 인코딩 | OPC UA → MQTT |
| api-gateway | Spring Cloud Gateway 5.1 (WebFlux) | 라우팅, JWT 검증·역할 인가, 사용자 헤더 주입, Rate Limit | REST/WebSocket |
| historian-svc | Spring Boot 4.2, JDBC, Kafka, STOMP | Sparkplug B·가스 페이로드 적재(TimescaleDB), 1분 집계 발행, 실시간 태그·이벤트 WebSocket | Kafka, REST, STOMP |
| production-svc | Spring Boot 4.2, JPA, Kafka | 생산계획·실적, 물질수지, 수율, 소프트센서 결과 반영 | REST, Kafka |
| asset-svc | Spring Boot 4.2 | 설비마스터(ISO 14224), PM 계획, 작업오더, 예지보전 알람 → WO 자동생성 | REST, Kafka |
| she-svc | Spring Boot 4.2 + Camunda 8.10 starter | 작업허가(PTW), 가스측정, LOTO, 아차사고, PSM 변경관리(MOC) | REST, BPMN |
| batch-svc | Spring Batch | 일일 생산보고, KPI 집계, 데이터 보존정책 | DB |
| ai-anomaly | Python FastAPI, PyTorch, scikit-learn | 회전기기 진동·온도 이상탐지, RUL 추정 | Kafka 구독/발행 |
| ai-softsensor | Python FastAPI, LightGBM | 실험실 품질값 실시간 추정 | Kafka |
| ai-energy | Python FastAPI, Pyomo/SciPy | 가열로 O2·연료 최적 설정 권고 | REST |
| ai-rag | Python FastAPI, LangGraph, Ollama, Oracle AI Vector Search | SOP·MSDS·사고사례 질의응답, PTW 위험성평가 초안 생성 | REST/SSE |
| ai-vision | Python, Ultralytics YOLO26, OpenCV | 안전모·보호구 미착용, 출입금지구역 침입 탐지 | MQTT 이벤트 |
| console-web | React 19.3, TypeScript 7, Vite 8, TanStack Query, ECharts, i18next | 운영콘솔(생산·설비·SHE·AI) | REST, WebSocket(STOMP) |
| twin-web | React Three Fiber (Three.js), glTF | 웹 3D 디지털 트윈, 태그 오버레이, 알람 히트맵 | WebSocket |
| she-mobile | React PWA | 현장 작업허가 결재, 가스측정값 입력, QR 설비 조회 | REST, 오프라인 캐시 |

---

## 4. 도메인 기능 설계

### 4.1 생산 (Production)
- 생산계획/실적: 일 단위 원유 투입량, 제품별(LPG·나프타·등유·경유·잔사유) 생산량
- **물질수지(Mass Balance)**: 투입 = 산출 + 손실, 불균형 ±2% 초과 시 계량기 이상 의심 알람
- **소프트센서**: 컬럼 온도·압력·환류비 → 나프타 95% 증류점 예측, 실험실값 입력 시 오차 추적·재학습 트리거
- 수율·원단위 KPI 대시보드

### 4.2 설비 (Asset / EAM)
- 설비마스터: ISO 14224 분류 (Equipment Class → Unit → Subunit → Maintainable Item)
- 예방정비(PM) 계획·이력, 작업오더(WO) 라이프사이클: 요청 → 계획 → 승인 → 작업 → 완료 → 평가
- **예지보전(PdM)**: 이상점수 임계 초과 → 알람 → WO 자동 초안 → 정비 담당 승인
- 신뢰성 지표: MTBF, MTTR, 가용도, 고장모드(FMEA) 파레토

### 4.3 안전환경 (SHE)
- **작업허가(PTW)** BPMN: 신청 → 위험성평가(AI 초안) → 가스측정(필수 게이트) → LOTO 확인 → 허가자 승인 → 작업 → 종료 확인
  - 가스농도(LEL·H2S·O2) 기준 초과 시 승인 버튼 비활성 + 자동 반려
  - 동일 설비 동시 작업 허가 충돌 검사(SIMOPS)
- 가스감지기 실시간 모니터링, 경보 단계(1차/2차) 에스컬레이션
- 아차사고/사고 보고, 원인분석(5Why), 개선조치 추적
- **PSM 변경관리(MOC)**: 설정값·설비 변경 시 검토·승인 이력
- PPE 비전 이벤트 → SHE 이벤트로 적재, 반복 위반 구역 히트맵

### 4.4 AI/DT 과제 상세

| 과제 | 입력 | 모델/기법 | 출력 | 평가 지표 |
|---|---|---|---|---|
| 회전기기 이상탐지 | 진동 RMS·스펙트럼, 베어링 온도, 전류 | LSTM-AutoEncoder + Isolation Forest 앙상블 | 이상점수, 기여 태그, RUL | Precision/Recall, 탐지 리드타임 |
| 품질 소프트센서 | 컬럼 프로파일 30여 태그 | LightGBM + SHAP 설명 | 증류점 추정값, 신뢰구간 | MAPE, R² |
| 가열로 에너지 최적화 | 연료량, O2, 배가스온도, 부하 | 회귀모델 + 제약 최적화(Pyomo) | 권장 O2/연료 설정 | 연료 원단위 절감률 |
| 안전문서 RAG | SOP, MSDS, 사고사례(가상) | LangGraph(검색→재순위→생성→출처검증), 로컬 LLM | 답변 + 출처, PTW 위험성평가 초안 | 정답률, 출처 정확도(RAGAS) |
| PPE 비전 | CCTV 샘플 영상 | YOLO 파인튜닝 (Label Studio 라벨링) | 미착용 이벤트 | mAP50 |
| 웹 디지털트윈 | 실시간 태그·알람 | glTF 모델 + 태그 바인딩 | 3D 상태·히트맵·What-if | 프레임 60fps, 지연 < 1s |

MLOps: Airflow 주간 재학습 → MLflow 등록 → 성능 비교 게이트 → Staging → Production 승격(수동 승인), 데이터 드리프트(PSI) 모니터링.

---

## 5. 데이터 설계

### 5.1 핵심 엔티티 (논리 ERD)

```mermaid
erDiagram
  SITE ||--o{ UNIT : has
  UNIT ||--o{ EQUIPMENT : has
  EQUIPMENT ||--o{ TAG : measures
  TAG ||--o{ TAG_VALUE : "hypertable"
  EQUIPMENT ||--o{ WORK_ORDER : maintained_by
  EQUIPMENT ||--o{ ANOMALY_EVENT : raises
  ANOMALY_EVENT ||--o| WORK_ORDER : creates
  EQUIPMENT ||--o{ WORK_PERMIT : target_of
  WORK_PERMIT ||--o{ GAS_TEST : requires
  WORK_PERMIT ||--o{ LOTO_POINT : isolates
  UNIT ||--o{ PRODUCTION_RESULT : produces
  PRODUCTION_RESULT ||--o{ LAB_RESULT : verified_by
  SOFTSENSOR_PRED }o--|| UNIT : estimates
  INCIDENT }o--|| UNIT : occurs_in
  MOC_REQUEST }o--|| EQUIPMENT : changes
  DOC_CHUNK }o--|| DOCUMENT : "vector"
```

### 5.2 저장 전략
| 데이터 | 저장소 | 정책 |
|---|---|---|
| 태그 시계열 | TimescaleDB hypertable | 원본 30일, 1분 연속집계 1년, 압축 7일 후 |
| 트랜잭션(WO·PTW·생산실적) | Oracle AI Database 26ai Free | 감사로그(Envers) |
| 이벤트 스트림 | Confluent Platform | 토픽별 7일 보존, Confluent Schema Registry |
| 문서 임베딩 | Oracle AI Vector Search | 문서 버전별 재색인 |
| 모델 아티팩트 | MLflow (로컬 볼륨) | 버전 관리 |

### 5.3 토픽/네임스페이스
- MQTT: `spBv1.0/ULSAN/DDATA/{edge}/{device}`
- MQTT(가스): `plantax/gas/{detectorId}/{gas}` (HiveMQ Edge Modbus 어댑터), PPE: `plantax/vision/ppe/{cameraId}`
- Kafka: `plant.tag.raw`, `plant.gas.raw`, `she.ppe.violation`, `plant.tag.1m`, `asset.anomaly`, `she.gas.alarm`, `prod.softsensor`, `plant.event` (JSON Schema 계약 `contracts/schemas/`, Schema Registry 등록)

---

## 6. 화면 설계 (Figma 와이어프레임 목록)

| ID | 화면 | 핵심 요소 |
|---|---|---|
| UI-01 | 플랜트 종합 현황 | 생산량·수율·에너지·안전 KPI 카드, 알람 타임라인 |
| UI-02 | 공정 P&ID 뷰 | SVG P&ID 위 실시간 태그값, 트렌드 팝업 |
| UI-03 | 설비 건전성 | 이상점수 히트맵, 기여 태그 SHAP, RUL, WO 생성 버튼 |
| UI-04 | 작업오더 관리 | 칸반(요청~완료), 이력, MTBF/MTTR |
| UI-05 | 작업허가(PTW) | BPMN 진행 단계, 가스측정 게이트, SIMOPS 충돌 경고 |
| UI-06 | 가스·PPE 관제 | 감지기 맵, 경보 단계, 비전 이벤트 스냅샷 |
| UI-07 | 소프트센서·품질 | 예측 vs 실험실 비교, 신뢰구간 |
| UI-08 | 에너지 최적화 | 현재/권장 설정 비교, 예상 절감액 |
| UI-09 | 안전 AI 어시스턴트 | 채팅 + 출처 문서 하이라이트 |
| UI-10 | 3D 디지털트윈 | 설비 클릭 → 상세, 알람 깜빡임, What-if 슬라이더 |
| UI-11 | AI 모델 운영 | 모델 버전, 성능 추이, 드리프트 |
| M-01~03 | SHE 모바일 | PTW 결재, 가스측정 입력, QR 설비조회 |

---

## 7. 비기능 설계

| 항목 | 설계 |
|---|---|
| 보안 | Keycloak OIDC + RBAC(운전원/정비원/안전관리자/허가권자/관리자), OT→IT 단방향(MQTT 브리지만 허용), 감사로그, OWASP ZAP·Trivy CI 게이트 |
| 가용성 | 엣지 Store&Forward(네트워크 단절 24h 버퍼), Kafka 재처리, Pod 다중화 |
| 성능 | 태그 5,000개 × 1초 주기 수집, API p95 < 300ms (k6 검증) |
| 관측성 | OTel 트레이스로 엣지→Kafka→서비스→UI 종단 추적, Grafana 대시보드·알람 |
| 품질 | 테스트 커버리지 70%+, SonarQube Quality Gate, 계약 테스트(OpenAPI) |
| 국제화 | UI ko/en, 문서 국/영문 |

---

## 8. PM·사업관리 설계 (PM/PL 역량 증빙)

### 8.1 사업 수행 단계 및 산출물
| 단계 | 기간 | 산출물 | 도구 |
|---|---|---|---|
| 0. 과제 발굴·제안 | 1주 | AI/DT 과제 캔버스, 기대효과·ROI 산정서, 제안서(요약 10p) | Confluence, Figma |
| 1. 분석 | 1.5주 | 현행 업무흐름(AS-IS)·개선(TO-BE) BPMN, 요구사항 정의서(기능·비기능 ID 부여), 유스케이스 | Camunda Modeler, Jira |
| 2. 설계 | 1.5주 | C4 아키텍처, ERD, API 명세, 화면설계, ADR 12건, 테스트 계획 | Structurizr, ERDCloud, Swagger |
| 3. 구축 | 5주 (2주 스프린트 ×2.5) | 소스, 단위/통합 테스트, 스프린트 리뷰 기록 | IDE, GitHub Actions |
| 4. 검증 | 1주 | 통합·성능·보안 테스트 결과서, AI 모델 평가서 | k6, ZAP, MLflow |
| 5. 운영전환 | 1주 | 운영 이관 체크리스트, Runbook, SLA/SLO, 장애대응 훈련 결과, 사용자 매뉴얼 | Confluence, Grafana |
| 6. 성과 보고 | 0.5주 | KPI 달성 보고서, 확산 로드맵(타 공장·타 공정) | Confluence |

총 약 **12주** (Jira 로드맵으로 Gantt·의존관계·마일스톤 관리)

### 8.2 관리 체계
- **WBS**: 3레벨(단계 → 산출물 → 작업), Jira Epic/Story/Sub-task 매핑
- **요구사항 추적표(RTM)**: 요구사항 ID ↔ 설계 ↔ 테스트케이스 ↔ 결과
- **리스크 대장**: 예) 현장 데이터 품질 불량 / LLM 환각 / OT 보안 승인 지연 → 영향도·발생가능성·대응책
- **이슈·변경관리**: 변경요청(CR) 템플릿, 영향도 분석
- **이해관계자 관리**: RACI(운전팀·정비팀·안전팀·IT·고객 PM)
- **주간 보고**: 진척률(EVM 간이: PV/EV), 리스크 Top3, 의사결정 요청 사항

### 8.3 ADR(설계 결정 기록) — 전문은 [docs/adr](adr/README.md)
1. OT 수집 언어로 C# 선택 (현장 Windows 서버·OPC UA .NET 표준 스택 친화)
2. OT Historian은 Ignition(운전원 화면용), IT 분석용 시계열은 TimescaleDB로 분리 (상용 PI 대체, SQL 분석 편의)
3. Sparkplug B 채택 (태그 메타데이터·상태 관리 표준화)
4. 로컬 LLM(Ollama) 채택 (고객 보안 정책상 외부 API 불가 가정)
5. PTW 워크플로에 Camunda 8 채택 (Camunda 7 CE 지원 종료, BPMN으로 현업과 프로세스 합의)
6. 3D 트윈을 웹(Three.js)으로 구현 (설치 없는 배포, 기존 Unity 대비 접근성)
7. 트랜잭션·벡터 DB로 Oracle AI Database 26ai Free 채택 (정유·화학 기간계에서 널리 쓰는 DBMS 계열, 벡터 검색 내장)
8. 이벤트 플랫폼으로 Confluent Platform Developer License 채택 (Schema Registry·MQTT 커넥터 포함)
9. Kafka Connect 워커만 7.9.11로 고정 (MQTT 커넥터 1.7.11의 Kafka 4.x 비호환 실측)
10. 인터페이스 명세를 구속력 있는 계약으로 운영 (다언어 병렬 구현)
11. 개발 모드 보안 절충(OPC UA 인증서 자동 신뢰, Keycloak dev 모드, 시연 계정)과 운영 전환 시 변경점
12. Kafka 값은 JSON, JSON Schema는 Schema Registry에 계약 검사용으로 등록

---

## 9. 시연 시나리오 (End-to-End 스토리)

1. **[설비]** process-sim이 P-101 펌프 베어링 열화 주입 → 진동 RMS 서서히 증가
2. **[AI]** ai-anomaly가 고장 약 30시간 전 이상 감지 → SHAP 기여 태그 표시 → asset-svc가 WO 초안 자동 생성
3. **[SHE]** 정비원이 모바일에서 PTW 신청 → ai-rag가 SOP·과거 사고사례 기반 위험성평가 초안 생성
4. **[SHE]** 가스측정 H2S 기준 초과 입력 → 승인 차단 → 재측정 정상 → LOTO 확인 → 허가자 승인
5. **[비전]** 작업 구역 카메라에서 안전모 미착용 탐지 → 경보·이벤트 기록
6. **[생산]** 정비 중 바이패스 운전으로 수율 변화 → 소프트센서가 품질 영향 실시간 추정
7. **[에너지]** 가열로 O2 권장값 적용 → 예상 연료 절감액 표시
8. **[트윈]** 전 과정이 웹 3D 트윈에서 알람·상태로 동기화
9. **[운영]** Grafana에서 종단 트레이스·SLO 확인, 장애 주입(Kafka 중단) → 엣지 버퍼 → 복구 후 재처리 확인

---

## 10. 저장소 구조

```text
PlantAX/
├─ docs/                     설계서, 인터페이스 명세, 버전 고정표
│  ├─ adr/                   ADR 12건
│  ├─ architecture/c4/       Structurizr DSL (C4)
│  ├─ pm/                    제안서, 과제 캔버스, WBS, 요구사항, RTM, 리스크, RACI, 주간보고, 테스트 계획
│  └─ ops/                   운영 이관 체크리스트, SLA/SLO, Runbook, 장애훈련 보고서, 사용자 매뉴얼
├─ proto/plantsim/v1/        gRPC 계약 (process-sim ↔ OPC UA 서버)
├─ contracts/schemas/        Kafka 토픽 JSON Schema (Schema Registry 등록)
├─ sim/process-sim/          Python: CDU 물리모델, REST·gRPC·Modbus TCP
├─ edge/                     C# .NET 11
│  ├─ plant-sim-opcua/       OPC UA 서버 (ISA-95 주소공간)
│  ├─ edge-collector/        OPC UA → Sparkplug B, SQLite Store&Forward
│  ├─ hivemq-edge/           Modbus 어댑터 + 브리지 설정
│  └─ tests/                 xUnit v3
├─ services/                 Gradle 멀티프로젝트 (Java 25, Spring Boot 4.2)
│  ├─ common/                오류 포맷, 사용자 컨텍스트, 이벤트 envelope
│  ├─ api-gateway/  historian-svc/  production-svc/
│  └─ asset-svc/  she-svc/ (Camunda 8 BPMN)  batch-svc/
├─ ai/                       Python 3.14 FastAPI
│  ├─ common/                Sparkplug 캐시, Kafka, MLflow, 합성 데이터, PSI
│  ├─ anomaly/ softsensor/ energy/ rag/ vision/
│  └─ pipelines/             Airflow 3.4 DAG (주간 재학습·게이트·승격, 일일 드리프트)
├─ web/                      React 19.3 + TypeScript 7 + Vite 8
│  ├─ console-web/           운영콘솔 UI-01~11, Playwright E2E
│  ├─ twin-web/              React Three Fiber 3D 트윈 (glTF)
│  └─ she-mobile/            현장 PWA (오프라인 큐)
├─ scada/
│  ├─ ignition/              Ignition 8.3 게이트웨이·Perspective 프로젝트 (파일 기반 설정)
│  └─ node-red/              현장 연계 프로토타입 (JavaScript)
├─ tests/k6/                 부하·PTW 흐름 시나리오
├─ scripts/demo_e2e.py       §9 시연 시나리오 자동 검증
├─ infra/
│  ├─ compose/               프로필 core·ai·workflow·scada·ops (+ Oracle·Timescale·Kafka·Connect·Keycloak·관측성 설정)
│  ├─ helm/plantax/          k3s 차트 (OT 영역 NetworkPolicy)
│  └─ argocd/                GitOps Application
└─ .github/workflows/        CI(빌드·테스트·E2E·이미지·Trivy·Sonar) / 보안(Trivy fs·ZAP)
```

---

## 11. 포트폴리오 패키지
| 항목 | 내용 |
|---|---|
| README (국/영문) | 문제정의 → 아키텍처 → 기술 매트릭스 → 실행 화면 → 성과 KPI |
| 시연 영상 | 3분, 9번 시나리오 순서 |
| PM 산출물 PDF | 제안서 요약, WBS/Gantt, RTM, 리스크대장, 운영이관 보고서 |
| 설계 문서 | C4, ERD, API, BPMN, ADR |
| AI 모델 카드 | 데이터·지표·한계·윤리(안전 판단의 최종 책임은 사람) |
| 기술 의사결정 근거 | "왜 이 기술인가" ADR 기반 설명, 확산 전략(타 공장·사업장 적용) |

## 12. 개발 마일스톤
| 마일스톤 | 완료 기준 |
|---|---|
| M1 데이터 파이프라인 | 시뮬레이터 → OPC UA → 엣지/HiveMQ Edge → HiveMQ → Confluent → TimescaleDB 1초 주기 적재, Ignition HMI 연결 |
| M2 도메인 서비스 | 생산·설비·SHE API + PTW BPMN 동작, Keycloak 연동 |
| M3 운영콘솔 | UI-01~08 화면, 실시간 WebSocket |
| M4 AI 서비스 | 이상탐지·소프트센서·에너지·RAG·비전 서빙 + MLflow 등록 |
| M5 디지털트윈·모바일 | twin-web, she-mobile PWA |
| M6 운영전환 | Helm/Argo CD 배포, 관측성, 성능·보안 테스트, 운영 문서 |
