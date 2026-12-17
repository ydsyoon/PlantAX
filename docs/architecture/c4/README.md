# C4 아키텍처 모델 (Structurizr DSL)

`workspace.dsl`은 PlantAX의 C4 모델을 코드로 관리한다. 요소·포트·프로토콜은 [interface-spec](../interface-spec.md)(구속력 있는 계약)과 [versions.md](../versions.md)를 기준으로 하며, 설계 결정 근거는 [ADR](../../adr/README.md)에 있다.

## 포함된 뷰

| 뷰 키 | 종류 | 내용 |
|---|---|---|
| `SystemContext` | System Context | 사용자 5역할(운전원·정비원·안전관리자·허가권자·IT 운영자), 외부 시스템(GitHub Models, 현장 F&G·DCS) |
| `Containers` | Container | 전체 컨테이너를 **Purdue 레벨 / IEC 62443 영역** 그룹으로 배치: L0-L1 현장·제어(시뮬레이션), L2-L3 OT 운영, L3.5 IT/OT DMZ, L4 IT 플랫폼, 사용자 접점, 관측성 |
| `OT-IT-DataPath` | Container | OPC UA → Sparkplug B(MQTT) → HiveMQ → Kafka Connect → Kafka → historian/AI (M1 경로) |
| `SHE-PTW` | Container | 작업허가·가스·PPE 흐름(she-svc, Camunda, ai-rag, Keycloak) |
| `AI-MLOps` | Container | AI 서비스 5종, Ollama, MLflow, Airflow |
| `DockerCompose` | Deployment | 단일 PC Docker Compose 프로필(core/ai/workflow/scada/ops)별 배치와 메모리 예산 |

관계선에는 프로토콜(OPC UA opc.tcp :4840, MQTT QoS1 Sparkplug B JSON, Kafka, gRPC :50051, Modbus TCP :5020, OIDC PKCE, STOMP/WebSocket 등)을 기술했다. 시연 전용 IT → OT 쓰기 경로(`/api/sim/**`, MOC SETPOINT)는 관계 설명에 "시연 전용"으로 표시했다(ADR-0011).

## 보는 방법 — Structurizr Lite

저장소 루트에서(PowerShell):

```powershell
docker run -it --rm -p 8081:8080 -v ${PWD}/docs/architecture/c4:/usr/local/structurizr structurizr/lite
```

일반 형식: `docker run -it --rm -p 8081:8080 -v <path>:/usr/local/structurizr structurizr/lite`

- 브라우저에서 http://localhost:8081 → 상단 뷰 목록에서 선택. 컨테이너가 많으므로 `Containers` 뷰는 자동 배치 후 수동으로 정리하면 레이아웃이 `workspace.json`에 저장된다(커밋 여부는 선택).
- 포트 8081은 호스트에서 production-svc(8081)와 겹친다. PlantAX `core` 프로필이 실행 중이면 `-p 8091:8080`처럼 다른 포트를 쓴다.
- 종료: 터미널에서 `Ctrl+C`(`--rm`으로 컨테이너 자동 삭제).

## 검증

`structurizr/cli` 최신 이미지는 "더 이상 업데이트되지 않으니 통합 도구(`structurizr/structurizr`, Structurizr vNext)로 이전하라"는 배너만 출력하고 검증 결과를 내지 않는다(2026-12-17 확인). 따라서 문법 검증은 통합 이미지로 수행한다. Lite도 같은 통합 도구로 이전될 수 있으므로, Lite 이미지가 동작하지 않으면 https://docs.structurizr.com/commands 의 로컬 실행 방법을 따른다.

```powershell
docker run --rm -v ${PWD}/docs/architecture/c4:/usr/local/structurizr structurizr/structurizr validate -workspace /usr/local/structurizr/workspace.dsl
```

- 2026-12-17 검증 결과: 오류 없음(exit 0), `export -format mermaid`로 6개 뷰 출력 확인.
- 다른 형식이 필요하면 `export -format plantuml|mermaid|json -output <dir>`.

## 유지 규칙

1. interface-spec의 포트·프로토콜·서비스가 바뀌면 같은 PR에서 이 DSL을 갱신한다.
2. 컨테이너 태그(`OT`, `Broker`, `Service`, `AI`, `Database`, `UI`, `Mobile`, `Ops`)로 스타일이 정해지므로 새 컨테이너에도 태그를 붙인다.
3. Kubernetes(Helm) 배포 뷰는 `infra/helm/plantax` 차트에 Kafka·Connect·Ollama·MLflow·Camunda가 추가된 뒤 별도 `deploymentEnvironment "k3s-Helm"`으로 추가한다.
