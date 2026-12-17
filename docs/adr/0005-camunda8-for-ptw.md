# ADR-0005 작업허가(PTW)·MOC 워크플로에 Camunda 8.10 채택 (로컬 상태기계 폴백 포함)

- 상태: 승인 (2027-01-26, W4)
- 결정자: 아키텍트(A), PL, 고객 안전팀(C — 프로세스 합의)
- 관련: [interface-spec §7.4](../architecture/interface-spec.md), `services/she-svc/src/main/resources/bpmn/ptw-process.bpmn`, `moc-process.bpmn`, CR-001

## 맥락

- PTW는 신청 → 위험성평가 → 가스측정(필수 게이트) → LOTO → 승인 → 작업 → 종료의 다단계·다역할 프로세스이며, 안전팀이 절차를 직접 검토·합의해야 한다.
- Camunda 7 Community Edition은 지원이 종료되었고(2025-10), 신규 과제는 Camunda 8을 기준으로 해야 한다.
- Camunda 8 Self-Managed는 비운영(개발·테스트) 용도로 무료이나 메모리 사용량이 커서(+2~3 GB) 시연 PC의 `core` 프로필에는 포함하기 어렵다.

## 결정

- BPMN 2.0 `ptw-process`, `moc-process`를 Camunda Desktop Modeler로 작성해 안전팀과 화면 공유로 합의한다.
- she-svc는 `camunda-spring-boot-starter` 8.10.13으로 Zeebe에 연결하고, 서비스 태스크 `ptw-risk-assessment` 잡 워커를 직접 처리한다. 상태 전이는 메시지 이벤트(`ptw-risk-confirmed`, `ptw-gas-test-passed`, `ptw-loto-verified`, `ptw-approved`, `ptw-closed`, correlationKey = permitNo)로 동기화한다.
- **도메인 규칙(가스측정 게이트, 2시간 유효, SIMOPS)은 she-svc가 소유**하고 BPMN은 흐름·가시성만 담당한다.
- `PLANTAX_CAMUNDA_ENABLED=false`(기본)이면 동일 상태기계를 she-svc 내부에서 실행한다 → `core` 프로필만으로 PTW 전 기능 동작. `workflow` 프로필에서 true로 전환.

## 대안

| 대안 | 기각 사유 |
|---|---|
| Camunda 7 CE / Operaton | 지원 종료 또는 커뮤니티 포크로 엔터프라이즈 고객 제안에 부적합 |
| Spring State Machine만 사용 | 현업과 BPMN 다이어그램으로 합의·모니터링(Operate)하는 장점 상실 |
| Flowable | 국내 제조 SI 레퍼런스·Desktop Modeler 생태계에서 Camunda 대비 열위 |

## 결과

- 장점: 안전팀이 이해하는 BPMN을 단일 기준으로 사용, Operate에서 인스턴스 추적, 엔진 장애 시에도 로컬 상태기계로 업무 지속.
- 단점: 상태가 she-svc(Oracle)와 Zeebe 두 곳에 존재 → 메시지 상관 실패 시 불일치 가능. she-svc를 원천(Source of Truth)으로 정의하고 Operate는 조회용으로 한정.
- 운영 전환 시 Camunda 운영 라이선스(Enterprise) 비용 검토 필요(01-proposal-summary 투자비 가정에 포함).
