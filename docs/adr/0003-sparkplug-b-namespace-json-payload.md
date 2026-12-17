# ADR-0003 Sparkplug B 토픽·상태 모델 채택 (페이로드는 JSON 인코딩)

- 상태: 승인 (2027-01-25, W4)
- 결정자: 아키텍트(A), OT/엣지 개발, AI 엔지니어(C)
- 관련: [interface-spec §5](../architecture/interface-spec.md), ADR-0001, ADR-0012

## 맥락

- 평문 MQTT는 토픽·페이로드 규칙이 프로젝트마다 달라 태그 메타데이터(단위·데이터타입)와 엣지 생존 상태를 소비자가 알 수 없다.
- Eclipse Sparkplug B는 토픽 네임스페이스(`spBv1.0/{group}/{NBIRTH|NDEATH|DBIRTH|DDATA}/{edge}/{device}`), BIRTH/DEATH 상태 관리, `bdSeq`/`seq` 시퀀스를 표준화한다.
- 표준 Sparkplug B 페이로드는 Protobuf이지만, 이 프로젝트에서는 MQTT Source Connector가 바이트를 그대로 Kafka로 넘기고(ADR-0008) Java·Python·TypeScript 소비자가 모두 해석해야 한다.

## 결정

- 토픽·상태 모델은 Sparkplug B를 따른다: group `ULSAN`, edge node `edge-01`, device `CDU`. NDEATH는 MQTT LWT로 등록, `seq` 0–255 순환.
- 페이로드는 **Sparkplug 구조를 유지한 JSON**으로 인코딩한다(spec §5.1). metric name = 태그 ID, `quality` = `GOOD|UNCERTAIN|BAD`.
- Store&Forward 재전송분은 `"historical": true`와 원래 timestamp를 유지한다.

## 대안

| 대안 | 기각 사유 |
|---|---|
| Sparkplug B Protobuf 원형 | 4개 언어 소비자 모두 Protobuf 디코더 필요, Kafka 메시지를 사람이 확인하기 어려움, Schema Registry 계약 검사(ADR-0012) 불가 |
| 자체 JSON 토픽 규칙 | 엣지 생존·재탄생(Rebirth) 처리를 재발명해야 함 |
| OPC UA PubSub over MQTT | 도구 지원(브로커·커넥터·분석 측)이 아직 제한적 |

## 결과

- 장점: 상태 관리 표준화, 사람이 읽을 수 있는 메시지, JSON Schema(`contracts/schemas/plant.tag.raw.json`)로 계약 검증 가능.
- 단점: **엄격한 Sparkplug B 호환 호스트(예: Ignition MQTT Engine)와는 직접 상호운용되지 않는다.** 이 프로젝트에서 Ignition은 OPC UA로 연결하므로 영향 없음. 운영 확산 시 Protobuf 인코딩 전환은 엣지 인코더 교체 + 커넥터 SMT 추가로 대응(별도 CR).
- 메시지 크기: Protobuf 대비 약 3~4배 크지만 태그 30여 개·1초 배치 규모에서 무시 가능. 5,000 태그 확산 시 재평가.
