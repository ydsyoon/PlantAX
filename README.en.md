# PlantAX — AI/DT Platform for Refining & Chemical Plants

[한국어](README.md)

PlantAX is a portfolio monorepo built around a fictional crude distillation unit (CDU) in Ulsan. It implements the full chain: **field data acquisition → event streaming → production, asset and safety (SHE) business systems → AI/DT services → operator console, web 3D digital twin and field mobile app**. It aims to show, in code and documents, the skills needed to take an AI/DT project for energy and chemical manufacturing from proposal through build to operations.

> The customer, data, incident cases and safety documents are all fictional.

[![3D digital twin equipment tour — pump P-101 in a degradation warning](docs/media/twin-tour.webp)](docs/media/twin-tour.mp4)

<sub>A 30-second equipment tour of the 3D digital twin (click for the MP4). The camera glides from the plant overview to column C-101, fired heater H-101, crude feed pump P-101 and gas detector GD-101, then back, orbiting each one. Each stop opens a panel with live tags, anomaly contributors and open work orders or permits; P-101 shows its degradation warning (vibration and bearing temperature out of range).</sub>

## Screens

Captured from the running stack (`core`, `ai` and `workflow` profiles), signed in as operator `op1`, with the P-101 pump degradation scenario in progress.

| | |
|---|---|
| [![Plant overview](docs/media/console-overview.png)](docs/media/console-overview.png)<br>**Plant overview** — production, yield, mass balance, energy and safety KPIs with a live alarm timeline | [![Asset health](docs/media/console-assets.png)](docs/media/console-assets.png)<br>**Asset health** — anomaly score, contributing tags, remaining useful life, predictive work order |
| [![Permit to work](docs/media/console-permit.png)](docs/media/console-permit.png)<br>**Permit to work** — Camunda 8 BPMN stages and a risk assessment drafted by a local LLM with cited sources | [![Energy optimisation](docs/media/console-energy.png)](docs/media/console-energy.png)<br>**Energy optimisation** — fired-heater O₂ setpoint (Pyomo + HiGHS), what-if and MOC request |
| [![Safety assistant](docs/media/console-assistant.png)](docs/media/console-assistant.png)<br>**Safety assistant** — RAG over Oracle 26ai vector search with highlighted evidence | [![Digital twin P-101](docs/media/twin-p101.png)](docs/media/twin-p101.png)<br>**Digital twin** — P-101 focus with anomaly contributors, open work order and permit |

More screens (P&ID, work orders, gas and PPE monitoring, soft sensor, model operations) are in [the Korean README](README.md#화면) and [docs/media](docs/media/).

## Capability map

| Capability | Evidence |
|---|---|
| Application development (**JavaScript, Spring Boot**) | 6 Spring Boot 4.2 services in `services/`, 3 React/TypeScript apps in `web/`, k6 scenarios, Node-RED flows |
| **Analysis & design** | [Design](docs/DESIGN.md), [binding interface spec](docs/architecture/interface-spec.md), [C4 model](docs/architecture/c4/), [12 ADRs](docs/adr/), [requirements](docs/pm/04-requirements.md) |
| AI/DT **PM / PL / project management** | [Proposal & ROI](docs/pm/01-proposal-summary.md), [WBS & schedule](docs/pm/03-wbs-schedule.md), [RTM](docs/pm/05-rtm.md), [risk register](docs/pm/06-risk-register.md), [RACI](docs/pm/07-stakeholder-raci.md), [weekly report](docs/pm/08-weekly-report-W06.md) |
| Manufacturing **production / asset / SHE** systems | Mass balance & soft sensor; ISO 14224 asset master, work orders & predictive maintenance; permit-to-work with gas-test gate, LOTO, SIMOPS and MOC on Camunda 8 BPMN |
| AI/DT delivery | Anomaly detection + RUL, quality soft sensor, fired-heater energy optimisation, safety-document RAG, PPE vision, web digital twin, MLOps |
| Proposal → build → **transition to operations** | [Handover checklist](docs/ops/01-transition-checklist.md), [SLA/SLO](docs/ops/02-sla-slo.md), [runbook](docs/ops/03-runbook.md), [measured incident drill](docs/ops/04-incident-drill-report.md) |
| Polyglot: **Java, C#, Python, React** | Java 25, C# 15 / .NET 11, Python 3.14, React 19.3 — each owns core functionality |

## Stack (latest mutually compatible versions as of Dec 2026, free editions / free developer licences)

- **Languages & frameworks:** Java 25 · Spring Boot 4.2 · Spring Cloud 2026.0 · C# 15 / .NET 11 · Python 3.14 / FastAPI · React 19.3 · TypeScript 7.0 · Vite 8.4 · Three.js / React Three Fiber
- **Industrial protocols:** OPC UA, Modbus TCP, MQTT 5 + Sparkplug B, gRPC
- **Commercial tools on free developer terms:** Ignition 8.3 (trial), HiveMQ Enterprise (evaluation), Confluent Platform 8.4 (developer licence), Oracle AI Database 26ai Free, Camunda 8.10 Self-Managed
- **Open source:** HiveMQ Edge, TimescaleDB, Keycloak, MLflow, Airflow, Ollama, Ultralytics YOLO26, OpenTelemetry / Prometheus / Grafana / Loki / Tempo, k3s / Helm / Argo CD
- **Quality & security:** JUnit + Testcontainers, xUnit v3, pytest, Vitest, Playwright, k6, Trivy, OWASP ZAP, SonarQube Cloud

Pinned versions and measured compatibility decisions are listed in [versions.md](docs/architecture/versions.md). For example, the Kafka Connect worker is pinned to 7.9.11 because the latest Confluent MQTT connector fails on Kafka 4.x.

## Quick start

```powershell
cd infra/compose
docker compose --profile core up -d --build
```

- Console: http://localhost:3000
- Twin: :3001
- Mobile: :3002
- Optional profiles: `ai`, `workflow` (Camunda), `scada` (Ignition, Node-RED), `ops` (observability)
- Demo users (password = username): `op1`, `mt1`, `sm1`, `pa1`, `admin1`

Run the end-to-end demo scenario: `py -3.14 scripts/demo_e2e.py`

## Verified results (local, 2026-12-17)

- **Tests:** all automated suites pass — Java 234, C# 49, Python 200+, web 129 unit tests, Playwright 16.
- **Pipeline:** 31 tags at 1 Hz land in TimescaleDB with no gaps over 5 s.
- **MQTT broker outage drill (60 s):** 1,574 buffered rows were replayed in order with zero data loss.
- **Kafka outage drill (60 s):** tag data was fully backfilled. The drill exposed a Connect worker hang, which led to a stricter health probe.
- **Anomaly detection:** first warning 24.7 simulated hours before failure (target ≥ 24 h), which auto-creates a predictive-maintenance work order.
- **Soft sensor:** MAPE 0.22%.
- **Energy optimisation:** 3.7% fuel saving.
- **RAG:** hit@4 1.00.
- **End-to-end demo (`scripts/demo_e2e.py`):** 11 of 11 steps pass through the gateway with real Keycloak tokens. The permit runs to completion as a Camunda 8 BPMN instance, and its risk-assessment draft is generated by a local qwen3:1.7b model over Oracle vector search.
