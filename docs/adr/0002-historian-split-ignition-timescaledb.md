# ADR-0002 Historian 이원화: OT는 Ignition, IT 분석은 TimescaleDB

- 상태: 승인 (2027-01-22, W3)
- 결정자: 아키텍트(A), PL, 고객 운전팀·IT팀(C)
- 관련: DESIGN §2.6, [interface-spec §7.1](../architecture/interface-spec.md), ADR-0008

## 맥락

- 정유·화학 업계 1위 공정 Historian은 AVEVA PI System이지만 무료판·무료 개발 라이선스가 없다(DESIGN §2.6).
- 운전원은 L2 HMI에서 초 단위 트렌드·알람을 봐야 하고, AI·생산·KPI 서비스는 L4에서 SQL로 대량 시계열을 조회해야 한다.
- IEC 62443 영역 분리상 L4 분석 부하가 L2 HMI 성능에 영향을 주면 안 된다.

## 결정

- **L2 (OT)**: Inductive Automation **Ignition 8.3.11** Perspective HMI + Tag Historian. OPC UA로 `plant-sim-opcua`에 직접 연결한다. 8.3 파일 기반 설정은 `scada/ignition`에서 git으로 관리한다.
- **L4 (IT)**: **PostgreSQL 18 + TimescaleDB 2.32** `historian-svc`가 Kafka `plant.tag.raw`·`plant.gas.raw`를 소비해 `tag_value` 하이퍼테이블에 적재한다.
  - 보존: 원본 30일, `tag_value_1m` 연속집계 1년, 7일 후 압축.
  - 조회 API: `/api/historian/tags/latest`, `/series`, `/stats`(장애 복구 검증용 `gapsOver5s`), STOMP `/topic/tags`.
- 두 Historian의 원천은 같은 OPC UA 주소공간이며, 태그 ID 규칙(`{설비ID}.{측정명}`)을 공유한다.

## 대안

| 대안 | 기각 사유 |
|---|---|
| 단일 Ignition Historian을 L4 분석에도 사용 | L2 → L4 직접 조회 conduit이 생기고, 트라이얼 2시간 리셋 시 분석 서비스까지 중단 |
| InfluxDB 3 Core | 오픈소스판 보존·쿼리 제약, SQL 조인(설비 마스터와 결합) 불편 |
| AVEVA PI | 무료 사용 불가 |

## 결과

- 장점: OT/IT 부하·장애 격리, AI 학습·KPI 집계가 표준 SQL로 가능, 무료 라이선스만으로 구성.
- 단점: 태그 메타가 두 곳에 존재 → `process-sim` 태그 사전(spec §2)을 단일 원천으로 두고 양쪽을 자동 생성하는 규칙 필요. 두 Historian 값의 미세한 타임스탬프 차이(엣지 데드밴드) 발생 가능.
- 운영 영향: 복구 검증은 IT Historian 기준(`gapsOver5s`)으로 수행한다(ops/03-runbook.md).
