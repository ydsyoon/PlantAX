# 05. 요구사항 추적표 (RTM)

> 요구사항([04-requirements.md](04-requirements.md)) ↔ 설계 근거([interface-spec](../architecture/interface-spec.md) §, [ADR](../adr/README.md)) ↔ 구현 모듈 ↔ 테스트. 테스트 경로는 디렉터리 단위이며, 상태는 초기값 "구현"이며, 2026-12-17 통합 검증(전 스택 기동 + `scripts/demo_e2e.py` 11/11 통과, 장애훈련 실측)으로 확인된 항목을 "검증완료"로 갱신했다. 나머지는 단위·통합 테스트 통과 상태로 UAT(W10)에서 갱신한다.
>
> 범례 — 상태: 구현 / 검증완료 / 결함 / 보류. `UAT-nn`은 [09-test-plan.md](09-test-plan.md) §5 시나리오.

## 1. 기능 요구사항

| 요구사항ID | 설계 근거(spec § / ADR) | 구현 모듈(path) | 테스트(path or k6/e2e scenario) | 상태 |
|---|---|---|---|---|
| FR-PRD-01 | §7.2 kpi/today | `services/production-svc` | `services/production-svc/src/test`, `tests/k6/api-load.js` | 구현 |
| FR-PRD-02 | §2.1 물질수지·meter-fault, §7.2 | `services/production-svc`, `sim/process-sim` | `services/production-svc/src/test`, `sim/process-sim/tests` | 구현 |
| FR-PRD-03 | §7.2 plans | `services/production-svc` | `services/production-svc/src/test` | 구현 |
| FR-PRD-04 | §7.2 results | `services/production-svc` | `services/production-svc/src/test` | 구현 |
| FR-PRD-05 | §6.4, §7.2 softsensor | `services/production-svc`, `web/console-web` (UI-07) | `services/production-svc/src/test`, `web/console-web/src/test` | 구현 |
| FR-PRD-06 | §7.2 랩 폴링·SOFTSENSOR_RETRAIN, §6.5 | `services/production-svc` | `services/production-svc/src/test` | 구현 |
| FR-PRD-07 | §7.5 | `services/batch-svc` | `services/batch-svc/src/test` | 구현 |
| FR-AST-01 | §7.3 equipment | `services/asset-svc` | `services/asset-svc/src/test`, `tests/k6/api-load.js` | 구현 |
| FR-AST-02 | §7.3 work-orders | `services/asset-svc` | `services/asset-svc/src/test` | 구현 |
| FR-AST-03 | §7.3 WO 상태, §9 인가 | `services/asset-svc`, `services/api-gateway` | `services/asset-svc/src/test`, `services/api-gateway/src/test` | 구현 |
| FR-AST-04 | §6.2, §7.3 자동 WO | `services/asset-svc` | `services/asset-svc/src/test`, UAT-02, `scripts/demo_e2e.py` | 검증완료 |
| FR-AST-05 | §7.3 reliability | `services/asset-svc` | `services/asset-svc/src/test` | 구현 |
| FR-AST-06 | §7.3 pareto | `services/asset-svc` | `services/asset-svc/src/test` | 구현 |
| FR-AST-07 | §7.3 anomalies | `services/asset-svc`, `web/console-web` (UI-03) | `services/asset-svc/src/test`, `web/console-web/src/test` | 구현 |
| FR-AST-08 | §7.3 pm-plans | `services/asset-svc` | `services/asset-svc/src/test` | 구현 |
| FR-SHE-01 | §7.4 permits / ADR-0005 | `services/she-svc` | `services/she-svc/src/test`, `tests/k6/ptw-flow.js`, `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-02 | §7.4 위험성평가, §8.4 / ADR-0004 | `services/she-svc`, `ai/rag` | `services/she-svc/src/test`, `ai/rag/tests`, `tests/k6/ptw-flow.js`, `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-03 | §7.4 가스측정 게이트 / CR-001 | `services/she-svc` | `services/she-svc/src/test`, `tests/k6/ptw-flow.js` (FAIL→PASS), `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-04 | §7.4 loto | `services/she-svc` | `services/she-svc/src/test`, `tests/k6/ptw-flow.js`, `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-05 | §7.4 approve 409, §9 인가 | `services/she-svc`, `services/api-gateway` | `services/she-svc/src/test`, `tests/k6/ptw-flow.js` (승인 409), `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-06 | §7.4 SIMOPS | `services/she-svc` | `services/she-svc/src/test`, `scripts/demo_e2e.py` (재실행 시 SIMOPS 409 실측) | 검증완료 |
| FR-SHE-07 | §7.4 상태 전이 | `services/she-svc` | `services/she-svc/src/test`, `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-08 | §7.4 Camunda / ADR-0005 | `services/she-svc` (`src/main/resources/bpmn`), `infra/compose/camunda` | `services/she-svc/src/test`, UAT-04(workflow 프로필), `scripts/demo_e2e.py` (workflow 프로필) | 검증완료 |
| FR-SHE-09 | §6.3, §7.4 gas | `services/she-svc`, `edge/hivemq-edge` | `services/she-svc/src/test`, UAT-04 | 구현 |
| FR-SHE-10 | §6.6, §7.4 ppe | `services/she-svc` | `services/she-svc/src/test`, UAT-05, `scripts/demo_e2e.py` | 검증완료 |
| FR-SHE-11 | §7.4 incidents | `services/she-svc` | `services/she-svc/src/test` | 구현 |
| FR-SHE-12 | §7.4 mocs / ADR-0011 #9 | `services/she-svc`, `sim/process-sim` | `services/she-svc/src/test`, UAT-07, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-01 | §6.2, §8.1 | `ai/anomaly` | `ai/anomaly/tests` | 구현 |
| FR-AI-02 | §2.1 펌프 열화(d=0.375), §8.1 | `ai/anomaly`, `sim/process-sim` | `ai/anomaly/tests`, UAT-02, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-03 | §6.2 contributions, §8.1 RUL | `ai/anomaly`, `web/console-web` (UI-03) | `ai/anomaly/tests`, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-04 | §2.1 T95, §6.4, §8.2 | `ai/softsensor` | `ai/softsensor/tests`, UAT-06, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-05 | §2.1 가열로, §8.3 | `ai/energy` | `ai/energy/tests`, UAT-07, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-06 | §8.4 ask·stream / ADR-0004 | `ai/rag`, `web/console-web` (UI-09) | `ai/rag/tests`, `ai/rag/eval` (qa.jsonl) | 구현 |
| FR-AI-07 | §8.4 ptw-risk | `ai/rag` | `ai/rag/tests`, `tests/k6/ptw-flow.js`, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-08 | §5, §6.6, §8.5 | `ai/vision` | `ai/vision/tests`, UAT-05, `scripts/demo_e2e.py` | 검증완료 |
| FR-AI-09 | DESIGN §4.4 MLOps, §11 MLFLOW | `ai/common` (`mlflow_registry.py`), `ai/pipelines` | `ai/common/tests` | 구현 |
| FR-AI-10 | DESIGN §4.4 PSI | `ai/common` (`drift.py`), `web/console-web` (UI-11) | `ai/common/tests` | 구현 |
| FR-DT-01 | §2, §4, §5.1, §6, §7.1 / ADR-0001·0002·0003·0008·0009 | `sim/process-sim`, `edge/plant-sim-opcua`, `edge/edge-collector`, `infra/compose/connect`, `services/historian-svc` | `edge/tests/PlantAX.EdgeCollector.Tests`, `services/historian-svc/src/test`, `sim/process-sim/tests`, [ops/04 훈련](../ops/04-incident-drill-report.md) | 검증완료 |
| FR-DT-02 | §3.3, §5.2 | `sim/process-sim`, `edge/hivemq-edge`, `infra/compose/connect` | `sim/process-sim/tests`, UAT-04 | 구현 |
| FR-DT-03 | §7.1 | `services/historian-svc` | `services/historian-svc/src/test`, `tests/k6/api-load.js` | 구현 |
| FR-DT-04 | §7.1 STOMP | `services/historian-svc`, `web/console-web` | `services/historian-svc/src/test`, `web/console-web/e2e` | 구현 |
| FR-DT-05 | DESIGN §4.4, §8.3 / ADR-0006 | `web/twin-web` | `web/twin-web/src`, UAT-08 | 구현 |
| FR-DT-06 | ADR-0002 | `scada/ignition` | UAT-08(scada 프로필), `scada/ignition/docs` 화면 캡처 | 검증완료 |
| FR-DT-07 | §3.1, §9 `/api/sim/**` | `sim/process-sim`, `services/api-gateway` | `sim/process-sim/tests`, `services/api-gateway/src/test`, `scripts/demo_e2e.py` | 검증완료 |
| FR-DT-08 | §10 Store&Forward | `edge/edge-collector` | `edge/tests/PlantAX.EdgeCollector.Tests` (StoreAndForwardBufferTests), UAT-09, [ops/04 훈련 B](../ops/04-incident-drill-report.md) | 검증완료 |
| FR-OPS-01 | §0 헬스 | 전 서비스 | `infra/compose/observability/prometheus.yml` 스크레이프 확인 | 구현 |
| FR-OPS-02 | `alerts.yml` | `infra/compose/observability` | UAT-09, [ops/04 훈련](../ops/04-incident-drill-report.md) | 구현 |
| FR-OPS-03 | §11 OTEL | `infra/compose/observability` | UAT-09 | 구현 |
| FR-OPS-04 | §7.1 보존, §7.5 retentionJob | `services/historian-svc`, `services/batch-svc`, `infra/compose/timescale` | `services/historian-svc/src/test`, `services/batch-svc/src/test` | 구현 |
| FR-OPS-05 | §9 X-User-* / ADR-0011 #6 | `services/common`, `services/api-gateway` | `services/api-gateway/src/test`, `scripts/demo_e2e.py` | 검증완료 |
| FR-OPS-06 | DESIGN §12 M6 | `infra/helm/plantax`, `infra/argocd` | `helm lint`/`helm template` (CI) | 구현 |
| FR-OPS-07 | [ops/03 Runbook §5](../ops/03-runbook.md) | `infra/compose` 볼륨 | 복구 리허설(운영전환 W11) | 구현 |

## 2. 비기능 요구사항

| 요구사항ID | 설계 근거(spec § / ADR) | 구현 모듈(path) | 테스트(path or k6/e2e scenario) | 상태 |
|---|---|---|---|---|
| NFR-01 | DESIGN §7 성능 | `services/api-gateway`, 전 도메인 서비스 | `tests/k6/api-load.js` | 구현 |
| NFR-02 | DESIGN §7 (5,000태그) | `edge/edge-collector`, `services/historian-svc` | 합성 부하 시나리오(확산 단계, 미작성) | 구현 |
| NFR-03 | DESIGN §1.2 | 전체 | [ops/02 SLO](../ops/02-sla-slo.md) 월간 측정 | 구현 |
| NFR-04 | DESIGN §1.2 | 전체 | [ops/04 훈련](../ops/04-incident-drill-report.md), 실측 완료 | 검증완료 |
| NFR-05 | §7.1 stats, §10 | `edge/edge-collector`, `services/historian-svc` | UAT-09, `edge/tests/PlantAX.EdgeCollector.Tests` | 구현 |
| NFR-06 | §9 / ADR-0011 | `services/api-gateway`, `infra/compose/keycloak` | `services/api-gateway/src/test`, `tests/k6/ptw-flow.js`, `scripts/demo_e2e.py` | 검증완료 |
| NFR-07 | DESIGN §7 보안 | `.github/workflows` (CI) | Trivy·ZAP 리포트 | 구현 |
| NFR-08 | DESIGN §3.1 / ADR-0011 | `infra/helm/plantax/templates/networkpolicy.yaml` | k3d 연결 시험(운영전환 W11) | 구현 |
| NFR-09 | DESIGN §7 품질 | 전체 | SonarQube Quality Gate | 구현 |
| NFR-10 | §6 / ADR-0010·0012 | `contracts/schemas`, `infra/compose/schema-init` | 계약 테스트(각 모듈 테스트 + Schema Registry 호환성 검사) | 구현 |
| NFR-11 | DESIGN §7 국제화 | `web/console-web`, `web/she-mobile` | `web/console-web/src/test` | 구현 |
| NFR-12 | DESIGN §4.4 트윈 | `web/twin-web` | UAT-08 (브라우저 성능 패널) | 구현 |
| NFR-13 | DESIGN §7 관측성 | `infra/compose/observability` | UAT-09 | 구현 |
| NFR-14 | DESIGN §2.2 / ADR-0007·0008 | `infra/compose/compose.yaml` | [ops/01 §8](../ops/01-transition-checklist.md) 점검 | 구현 |
| NFR-15 | DESIGN §2.5 | `infra/compose/compose.yaml` | `docker stats` 측정(검증 W10) | 구현 |
| NFR-16 | §7.4, §8.4 / ADR-0004 | `ai/rag`, `services/she-svc` | `ai/rag/tests`, `services/she-svc/src/test` | 구현 |
