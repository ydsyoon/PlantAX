# ADR (Architecture Decision Records) 색인

PlantAX의 주요 설계 결정을 기록한다. 형식은 **상태 / 맥락 / 결정 / 대안 / 결과(장단점)** 이며, 일자는 가상 프로젝트 일정(2027-01-04 착수, 12주) 기준이다. 실제 검증일이 다른 경우 본문에 병기한다.

| ADR | 제목 | 상태 | 영역 | DESIGN 근거 |
|---|---|---|---|---|
| [0001](0001-ot-collector-in-csharp.md) | OT 수집 계층 언어로 C# (.NET 11) 채택 | 승인 | 엣지/OT | §8.3-1 |
| [0002](0002-historian-split-ignition-timescaledb.md) | Historian 이원화: Ignition(L2) + TimescaleDB(L4) | 승인 | 데이터 | §8.3-2 |
| [0003](0003-sparkplug-b-namespace-json-payload.md) | Sparkplug B 토픽·상태 모델 채택(JSON 페이로드) | 승인 | 엣지/메시징 | §8.3-3 |
| [0004](0004-local-llm-ollama.md) | 로컬 LLM(Ollama) 기본, 추출형 폴백 필수 | 승인 | AI | §8.3-4 |
| [0005](0005-camunda8-for-ptw.md) | PTW·MOC 워크플로에 Camunda 8.10 채택 | 승인 | SHE | §8.3-5 |
| [0006](0006-web-3d-twin-threejs.md) | 3D 트윈을 웹(Three.js/R3F)으로 구현 | 승인 | DT/UI | §8.3-6 |
| [0007](0007-oracle-ai-database-26ai-free.md) | 트랜잭션·벡터 DB로 Oracle AI Database 26ai Free | 승인 | 데이터 | §8.3-7 |
| [0008](0008-confluent-platform-developer-license.md) | 이벤트 플랫폼으로 Confluent Platform Developer License | 승인 | 메시징 | §8.3-8 |
| [0009](0009-kafka-connect-worker-7-9.md) | Connect 워커만 7.9.11 고정(브로커 8.4.1) | 승인 | 메시징/버전 | versions.md 결정 기록 |
| [0010](0010-interface-spec-as-binding-contract.md) | interface-spec를 구속력 있는 단일 계약으로 운영 | 승인 | 거버넌스 | §8.2 |
| [0011](0011-dev-mode-security-tradeoffs.md) | 개발·시연 모드 보안 절충과 운영 전환 변경 사항 | 승인(운영 전환 시 재검토) | 보안 | §7 |
| [0012](0012-json-over-kafka-with-schema-registry-contracts.md) | Kafka는 JSON 평문, JSON Schema는 계약 검사용 등록 | 승인 | 메시징/계약 | §5.2 |

## 작성 규칙

1. 파일명 `NNNN-kebab-title.md`, 번호는 재사용하지 않는다.
2. 상태: `제안` → `승인` → (`대체됨: ADR-xxxx` | `폐기`). 승인된 ADR은 수정하지 않고 새 ADR로 대체한다.
3. interface-spec 변경을 수반하는 결정은 반드시 ADR을 남긴다(ADR-0010).
4. 결정자는 RACI 표기(A=최종 승인, R=작성, C=협의, I=통보)로 적는다([07-stakeholder-raci](../pm/07-stakeholder-raci.md)).

> 참고: DESIGN.md §8.3 목록은 6번 항목이 7·8번 뒤에 적혀 있으나, 본 색인은 번호 순서를 기준으로 한다.
