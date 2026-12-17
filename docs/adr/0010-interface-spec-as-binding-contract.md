# ADR-0010 interface-spec.md를 구속력 있는 단일 계약으로 운영 (다언어 병렬 개발)

- 상태: 승인 (2027-01-29, W4 설계 승인 게이트 G2)
- 결정자: PL(A), 아키텍트(R), 전 개발 파트(C)
- 관련: [interface-spec.md](../architecture/interface-spec.md), ADR-0012, `contracts/schemas/*.json`, `proto/plantsim/v1/plantsim.proto`

## 맥락

- 구축 기간 5주 동안 Java(Spring 6개 서비스), C#(엣지 2개), Python(시뮬레이터 + AI 5개), TypeScript(웹 3개)가 **동시에** 개발된다.
- 설계서(DESIGN.md)는 의사결정·범위 문서라 포트·토픽·필드명·상태값·오류코드 수준의 정밀도가 없다. 이 공백을 각 파트가 임의로 메우면 통합 단계(W10)에서 결함이 몰린다.
- 시뮬레이터 물리 모델의 기준값(예: 고장 30 sim h 전 VIB ≈ 2.76, O2 4.0→2.0 시 연료 3.7% 절감)이 AI 평가 기준과 일치해야 한다.

## 결정

- `docs/architecture/interface-spec.md`를 **구현 기준 단일 계약**으로 지정한다. DESIGN.md와 충돌 시 spec이 우선한다.
- 범위: 포트·호스트(§1), 태그 사전·물리 모델(§2), REST·gRPC·Modbus·OPC UA·MQTT·Kafka 메시지, 상태기계·오류코드, 보안 역할·경로 인가, 환경 변수, 웹 런타임 설정.
- 기계 검증 가능한 부분은 산출물로 분리: Kafka JSON Schema(`contracts/schemas`, ADR-0012), gRPC proto, springdoc OpenAPI.
- 변경 절차: spec 변경은 변경요청(CR) → PL 승인 → spec 수정 + ADR(필요 시) → 영향 파트 공지. 버전은 versions.md에서 별도 관리.

## 대안

| 대안 | 기각 사유 |
|---|---|
| 서비스별 OpenAPI만 유지 | Kafka·MQTT·OPC UA·물리 모델 계약을 표현하지 못함 |
| 모노레포 공통 라이브러리(코드 공유) | 4개 언어 간 공유 불가 |
| 구두·Jira 코멘트 합의 | 추적 불가, RTM 근거로 사용 불가 |

## 결과

- 장점: 파트 간 대기 없이 병렬 개발(모의 응답 `web/console-web/.env.mock` 등), RTM의 "설계 근거" 열을 spec 절 번호로 일관되게 연결, 통합 결함 조기 차단.
- 단점: spec 자체가 병목·단일 실패점이 될 수 있음 → PL이 일 1회 변경 검토, 사소한 오탈자는 즉시 수정 허용.
- 측정: 통합 단계 결함 중 "계약 불일치" 원인 비율을 테스트 결과서에서 집계(목표 < 10%).
