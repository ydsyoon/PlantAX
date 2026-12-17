# 04. 장애대응 훈련 결과 보고서 — DR-2027-01 Kafka 브로커 중단

> 가상 고객 PoC 운영전환 단계 훈련(DESIGN §9 9단계). **측정값은 2026-12-17 개발 환경(docker compose `core` 프로필, 실제 컨테이너)에서 수행한 사전 실측 결과다.** 고객 현장 훈련(DR-2027-01)에서 같은 절차로 재측정해 갱신한다.

## 1. 개요

| 항목 | 내용 |
|---|---|
| 훈련 ID | DR-2027-01 |
| 일시 | 2027-03-17(수) 14:00~15:30 (예정) |
| 장소·환경 | 시연 PC, Docker Compose 프로필 `core` + `ai` + `ops`, `SIM_SEED=42`, `timeScale=60` |
| 주관 / 참여 | 주관: 수행사 PL · 수행: 수행사 아키텍트 · 관찰·기록: 수행사 QA · 참관: 고객 IT 운영 3명(교육 E-04 연계), 고객 OT보안 1명 |
| 목적 | ① Kafka 단일 브로커(ADR-0008 SPOF) 장애 시 버퍼링·재처리로 **데이터 무손실** 확인 ② **MTTR ≤ 30분** 검증 ③ Runbook §4.1·§4.2 절차의 운영자 수행 가능성 확인 |
| 관련 요구사항 | NFR-04(MTTR), NFR-05(무손실), FR-OPS-02(알람), FR-DT-08(S&F), UAT-09 |
| 관련 리스크 | R-06(단일 브로커), R-13(HiveMQ 세션 큐 한도) |

## 2. 시나리오

### 2.1 사전 조건 (T−30분)

- [ ] 전 서비스 헬스 정상(Runbook §3.1), Connect 3개 RUNNING, `:8110/health` `buffered:0`
- [ ] 정상 운전 30분 경과 후 **기준선 측정**: 직전 30분 `GET :8084/api/historian/stats` → `rows`, `gapsOver5s`(엣지 데드밴드에 의한 평시 간격 포함)
- [ ] Grafana `plantax-slo` 대시보드, HiveMQ Control Center(`:8880`) 화면 녹화 시작
- [ ] 참관자에게 안전 원칙 공지: 훈련 중 PTW 승인 금지

### 2.2 단계

| 단계 | 시각(예정) | 행위 | 명령 / 관찰 |
|---|---|---|---|
| A1 장애 주입 | T0 = 14:00 | Kafka 정지 | `docker compose -f infra/compose/compose.yaml stop kafka` |
| A2 탐지 | T0 ~ +5분 | 증상 탐지(직접 알람 없음 — 아래 관찰 포인트) | `tags/latest` `ts` 정체, Connect 태스크 상태, 도메인 서비스 health(kafka DOWN), `ApiErrorRateHigh` 발화 여부 |
| A3 영향 확인 | +5분 | OT 측 정상 확인 | Ignition HMI 갱신, `:8110/health` `mqttConnected:true`·`buffered` 변화 없음(예상), HiveMQ 커넥터 세션 큐 적재량 |
| A4 장애 지속 | +5 ~ +15분 | 10분간 유지 | HiveMQ 큐 증가 추이 기록 |
| A5 복구 | +15분 | Kafka 기동·Connect 확인 | `docker compose ... start kafka` → healthy → `GET :8883/connectors?expand=status`, 필요 시 `restart?includeTasks=true&onlyFailed=true` |
| A6 재처리 확인 | +15 ~ +30분 | 소비 지연 해소 | `kafka-consumer-groups --describe --all-groups` LAG → 0 |
| A7 무손실 검증 | +30분 | 장애 구간 통계 | `GET :8084/api/historian/stats?from=<T0−5분>&to=<복구+5분>` → `gapsOver5s` 기준선 비교 |
| B1 엣지 S&F 주입 | 14:50 | HiveMQ 정지(엣지 S&F 경로 검증) | `docker compose ... stop hivemq` → `EdgeMqttDisconnected`(30초), `EdgeBufferGrowing` 관찰 |
| B2 복구 | 15:00 | HiveMQ 기동 | `docker compose ... start hivemq` → `buffered` → 0, 재전송분 `historical:true` |
| B3 검증 | 15:10 | 통계·HMI | `gapsOver5s` 기준선 비교, UI-06 가스값 재개 |
| 종료 | 15:30 | 원복·회고 | 헬스 전체 정상 확인, 핫워시(Hot wash) 15분 |

> **설계 확인 사항**: DESIGN §9는 "Kafka 중단 → 엣지 버퍼"로 서술하나, edge-collector의 Store&Forward는 **MQTT 연결 단절 시에만** 동작한다(spec §10). Kafka 단독 장애 시 버퍼링은 Connect MQTT 소스의 지속 세션을 통해 HiveMQ에서 일어나는 것으로 예상되므로, 훈련을 A(Kafka)·B(HiveMQ) 두 단계로 구성해 두 경로를 모두 검증한다.

## 3. 측정 결과

| # | 지표 | 목표 | 측정값 | 판정 |
|---|---|---|---|---|
| 1 | A 탐지 시간(T0 → 운영자 인지) | ≤ 5분 | 자동 알람 없음(Kafka 미수집, F-1) — `tags/latest` 정지로 수동 인지 | 불합격 |
| 2 | A 복구 시간(T0 → `tags/latest` 갱신 재개) | ≤ 30분(MTTR) | 약 5분(Kafka 60초 정지 + Connect 워커 수동 재시작 포함) | 합격 |
| 3 | A Connect 태스크 상태(장애 중 / 복구 후) | 복구 후 3개 RUNNING | Kafka 복구 후 커넥터 3개 `UNASSIGNED`(herder가 "Catching up to assignment's config offset"에서 정지) → 워커 재시작 후 3개 RUNNING | 조건부 |
| 4 | A 소비 지연 해소 시간 | ≤ 15분 | 워커 재시작 후 1분 이내 | 합격 |
| 5 | A 장애 구간 `gapsOver5s` − 기준선 | 0 | 6 (OPC UA 태그 25개는 0, 가스 태그 6개가 각 116초 결측 — Connect 정지 구간) | 불합격 |
| 6 | A 장애 구간 `rows` / 기대 행 수(태그 × 초) | ≥ 99.9% | 약 92.6% (OPC UA 태그 100%: HiveMQ 지속 세션 큐로 전량 백필 / 가스 태그 약 62%) | 불합격 |
| 7 | A HiveMQ 세션 큐 최대 적재량 / 큐 한도 | 한도 미만 | 미측정(Control Center 지표 수집 미구성) | — |
| 8 | B `EdgeMqttDisconnected` 발화 지연 | ≤ 1분(규칙 30초 + 스크레이프 15초) | 미측정(사전 실측 시 ops 프로필 미기동). `/health`의 `mqttConnected:false`는 즉시 반영 확인 | — |
| 9 | B 엣지 `buffered` 최대값 / 0 복귀 시간 | 복구 후 ≤ 5분 내 0 | 60초 정지 시 1,574행 적재 → 재연결 후 1분 이내 0 (NBIRTH·DBIRTH 후 `historical:true` 시간순 재전송) | 합격 |
| 10 | B 장애 구간 `gapsOver5s` − 기준선 | 0 | 0 (31개 태그, 116초 창에 3,623행) | 합격 |
| 11 | 운영자 Runbook 단독 수행(고객 IT) | 2선 개입 없이 완료 | 고객 훈련(DR-2027-01)에서 측정 예정 | — |

기준선(사전 측정): 31개 태그 × 1 Hz(약 31행/초), 평시 `gapsOver5s` = 0.

## 4. 타임라인 기록

| 시각 | 이벤트 | 기록자 |
|---|---|---|
| | 장애 주입(A1) | QA |
| | 최초 인지(누가, 어떤 신호로) | QA |
| | 복구 조치 시작 | QA |
| | Kafka healthy | QA |
| | Connect RUNNING | QA |
| | LAG 0 | QA |
| | B1 ~ B3 | QA |

## 5. 발견 사항 및 개선 조치

사전에 식별된 확인 포인트(훈련 후 결과 기입):

| # | 확인 포인트 | 결과 | 개선 조치(안) | 담당 | 기한 |
|---|---|---|---|---|---|
| F-1 | Kafka가 Prometheus 수집 대상이 아니어서 직접 알람이 없음 | 사전 실측에서 확인(항목 1) | Kafka·Connect JMX exporter 추가 또는 `tags/latest` 신선도 블랙박스 알람(SLO-07) | 아키텍트 | 파일럿 전 |
| F-2 | HiveMQ 세션 큐 한도와 장애 허용 시간의 관계 | 측정 예정 | 커넥터 클라이언트 큐 한도 명시 설정, 허용 시간을 Runbook에 기재 | 아키텍트 | 파일럿 전 |
| F-3 | Connect 태스크 자동 복구 여부 | 사전 실측에서 자동 복구 실패 확인(브로커 재기동 후 herder 정지, 가스 116초 손실) | 조치 완료: Connect 헬스체크가 커넥터·태스크 `UNASSIGNED/FAILED`를 비정상으로 판정 → k8s liveness probe로 워커 자동 재시작. Compose에서는 Runbook의 `docker compose restart connect` 단계 유지 | 아키텍트 | 03-26 |
| F-4 | 재전송(`historical:true`) 데이터의 AI 추론 영향(지연 스냅샷으로 인한 오경보) | 설계로 해소: `plantax_ai_common.sparkplug` 최신값 캐시는 historical 재전송이 더 새로운 값을 덮어쓰지 않음(단위 테스트 포함) | 추가 조치 불필요, 재학습 데이터에는 historian 경유로 포함 | AI 엔지니어 | 03-26 |
| F-5 | 평시 `gapsOver5s` 기준선이 0이 아닐 경우(데드밴드) 판정 기준 | 사전 실측 기준선 0 확인 | 판정을 "기준선 대비 증가 0"으로 고정, 데드밴드 설정값 기록 | QA | 훈련 당일 |

## 6. 결론 (훈련 후 기입)

| 항목 | 내용 |
|---|---|
| 종합 판정 | 사전 실측: 조건부 합격(단계 B 합격, 단계 A는 F-1·F-3 조치 후 고객 훈련에서 재측정) |
| MTTR 목표 달성 | 사전 실측 약 5분 — 목표(30분) 달성 |
| 데이터 무손실 | 단계 B 무손실 / 단계 A 가스 태그 116초 손실(F-3) |
| 후속 조치 | 위 F-1~F-5 결과에 따라 리스크 대장(R-06, R-13) 갱신 |

## 7. 서명

| 구분 | 역할 | 성명 | 서명 | 일자 |
|---|---|---|---|---|
| 작성 | 수행사 PL | | | |
| 검토 | 수행사 아키텍트 | | | |
| 확인 | 고객 IT 운영 책임자 | | | |
| 확인 | 고객 OT보안 담당 | | | |
