# ADR-0008 이벤트 플랫폼으로 Confluent Platform(Developer License) 채택

- 상태: 승인 (2027-01-25, W4)
- 결정자: 아키텍트(A), PL, 고객 IT팀(C)
- 관련: DESIGN §2.2, [interface-spec §6](../architecture/interface-spec.md), ADR-0009, ADR-0012, 리스크 R-06

## 맥락

- OT(MQTT)와 IT(Spring·Python 서비스) 사이에 재처리 가능한 내구성 있는 이벤트 버스가 필요하다(장애 후 재처리, 다중 소비자).
- MQTT → Kafka 브리지로 업계에서 가장 많이 쓰이는 것은 Confluent MQTT Source Connector(상용)이며, Schema Registry·Control Center와 함께 제공된다.
- Confluent Platform Developer License는 **단일 브로커 클러스터에서 무기한 무료**로 상용 기능을 사용할 수 있다.

## 결정

- `confluentinc/cp-server` 8.4.1 KRaft 단일 노드(broker+controller), 토픽 8개(파티션 3, RF 1, 보존 7일, 자동 생성 금지 — `infra/compose/kafka/topics.sh`).
- `cp-schema-registry` 8.4.1(호환성 `BACKWARD`), MQTT Source Connector 3종: `mqtt-tags`(spBv1.0/ULSAN/# → `plant.tag.raw`), `mqtt-gas`(→ `plant.gas.raw`), `mqtt-ppe`(→ `she.ppe.violation`). 키 = MQTT 토픽, 값 = 원본 바이트.
- Connect 워커 버전은 커넥터 호환성 때문에 별도 결정(ADR-0009).

## 대안

| 대안 | 기각 사유 |
|---|---|
| Apache Kafka + 자체 MQTT 브리지 | 브리지 신뢰성(오프셋·재시도) 직접 구현 필요 |
| HiveMQ Kafka Extension | Enterprise 확장으로 평가 기간 제약, 커넥터 생태계 대비 범용성 낮음 |
| Redpanda Community | Confluent 상용 커넥터 사용 불가, 업계 표준성 열위 |

## 결과

- 장점: 업계 표준 스택을 무료로 시연, 7일 보존으로 AI 재학습·장애 재처리 가능, Schema Registry로 계약 검증(ADR-0012).
- 단점: **단일 브로커·RF 1 → 브로커 장애 시 전체 이벤트 경로 중단**(SPOF). 시연 환경에서는 수용하고, 장애 동안의 버퍼링은 HiveMQ 지속 세션과 엣지 S&F가 담당(Runbook §4.1). 운영 전환 시 3브로커·RF 3 + Enterprise 라이선스 필요.
- Control Center(`ops` 프로필, :9021)는 메모리 여유가 있을 때만 기동.
