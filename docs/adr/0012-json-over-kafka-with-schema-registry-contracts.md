# ADR-0012 Kafka 메시지는 일반 JSON, JSON Schema는 Schema Registry에 "계약 검사용"으로만 등록

- 상태: 승인 (2027-01-28, W4)
- 결정자: 아키텍트(A), PL, AI 엔지니어·백엔드 개발(C)
- 관련: [interface-spec §6](../architecture/interface-spec.md), `contracts/schemas/*.json`, `infra/compose/schema-init/register.py`, ADR-0003·0008·0010

## 맥락

- Kafka 생산자·소비자가 Java(Spring Kafka), Python(aiokafka), MQTT Source Connector(원본 바이트 전달)로 섞여 있다.
- Schema Registry 와이어 포맷(매직 바이트 + 스키마 ID 5바이트 접두)은 커넥터가 MQTT 원본 바이트를 넘기는 `plant.tag.raw`·`plant.gas.raw`·`she.ppe.violation`에 적용할 수 없다.
- 그럼에도 토픽별 메시지 구조를 기계적으로 검증하고, 스키마 변경이 하위 호환인지 확인하는 장치가 필요하다.

## 결정

- 모든 Kafka 값은 **UTF-8 JSON 평문**(와이어 포맷 아님). 키는 문자열.
- 토픽별 JSON Schema를 `contracts/schemas/{topic}.json`에 두고, `schema-init` 컨테이너가 Schema Registry 주제 `{topic}-value`로 등록한다. 레지스트리 호환성 수준은 `BACKWARD`.
- 용도는 ① 계약 레지스트리(Control Center에서 조회) ② CI 호환성 검사(스키마 변경 PR 시 `POST /compatibility/subjects/{topic}-value/versions/latest`) ③ 각 언어 테스트에서 샘플 메시지 검증.
- 런타임 직렬화기는 일반 JSON(Spring `JsonSerializer`/`StringSerializer`, Python `json`)을 사용한다.

## 대안

| 대안 | 기각 사유 |
|---|---|
| Avro + Schema Registry 와이어 포맷 | 커넥터 원본 바이트 토픽에 적용 불가, Python·C# 개발 부담, 메시지 가독성 저하 |
| JSON Schema 와이어 포맷(KafkaJsonSchemaSerializer) | 소비자 전원이 Confluent 역직렬화기 필요 → aiokafka·커넥터와 불일치 |
| 스키마 없이 JSON | 계약 드리프트를 통합 단계에서야 발견 |

## 결과

- 장점: 4개 언어가 표준 라이브러리만으로 송수신, 메시지를 kcat/Control Center에서 바로 읽을 수 있음, 스키마 진화 규칙은 레지스트리로 강제.
- 단점: 브로커·직렬화기 수준의 런타임 강제가 없음 → 잘못된 메시지가 실제로 발행될 수 있다. 소비자는 방어적 파싱(누락 필드 무시, 오류 메시지 로그 후 skip)을 구현하고, 계약 테스트(테스트 계획 §3.3)로 보완한다.
- 운영 확산 시 메시지량이 커지면(5,000 태그) Protobuf 전환과 함께 재평가(ADR-0003).
