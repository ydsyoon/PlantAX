# 02. SLA / SLO / SLI 정의

> 가상 고객 PoC·파일럿 운영 기준. SLI 산식은 실제 수집 중인 메트릭([prometheus.yml](../../infra/compose/observability/prometheus.yml))과 알람 규칙([alerts.yml](../../infra/compose/observability/alerts.yml)), 릴리스 게이트는 k6 임계값([tests/k6](../../tests/k6/README.md))과 일치시킨다.

## 1. 용어와 적용 범위

| 용어 | 의미 |
|---|---|
| SLI | 서비스 수준 지표 — 측정 가능한 메트릭 산식 |
| SLO | 내부 목표 — SLI의 월간 목표값(30일 롤링) |
| SLA | 고객과의 약속 — SLO보다 느슨하게, 위반 시 조치 포함 |
| 측정 지점 | 사용자 체감 기준은 **api-gateway**(모든 `/api/**` 경유), 데이터 경로는 edge-collector·historian-svc |

- 계획 정지(48시간 전 공지), Ignition 트라이얼 리셋(시연 환경), 고객 귀책(네트워크·OT 승인)은 측정에서 제외한다.

## 2. SLI·SLO

| ID | 사용자 여정 | SLI 산식(PromQL / 측정) | SLO(30일) | 알람(`alerts.yml`) | 릴리스 게이트(k6) |
|---|---|---|---|---|---|
| SLO-01 | 서비스 가용성 | `avg_over_time(up{job=~"spring\|python\|edge"}[30d])` 서비스별 | **≥ 99.5%** | `ServiceDown`: `up == 0` 1분 지속 → critical | — |
| SLO-02 | API 요청 성공률 | `1 − sum(rate(http_server_requests_seconds_count{job="spring",status=~"5.."}[30d])) / sum(rate(http_server_requests_seconds_count{job="spring"}[30d]))` (게이트웨이 인스턴스 기준) | **≥ 99.5%** | `ApiErrorRateHigh`: 5xx > 1% 5분 지속 → warning | `http_req_failed` < 1% |
| SLO-03 | 조회 응답성 | 5분 창별 `histogram_quantile(0.95, …http_server_requests_seconds_bucket{uri!~"/actuator.*"}…)` < 0.3 s인 창의 비율 | **≥ 99%의 5분 창에서 p95 < 300 ms** | `ApiLatencyP95High`: p95 > 300 ms 5분 지속 → warning | 읽기 `p(95)<300`, 시계열 `p(95)<500` |
| SLO-04 | OT 수집 연결성 | `avg_over_time(plantax_edge_mqtt_connected[30d])` | ≥ 99.5% | `EdgeMqttDisconnected`: == 0 30초 → critical | — |
| SLO-05 | 데이터 완전성 | 장애 복구 후 `/api/historian/stats?from&to` `gapsOver5s` − 평시 기준선 | **증가 0**(단절 ≤ 24h, S&F 한도 내) | `EdgeBufferGrowing`: 버퍼 > 10,000 2분 → warning | 훈련으로 검증(ops/04) |
| SLO-06 | 장애 복구 | 알람 발화 → 해소까지 시간(Alertmanager 이벤트, 장애 대장) | **MTTR ≤ 30분**(Sev1·Sev2 월 평균) | — | 훈련으로 검증 |
| SLO-07 | 데이터 신선도 | `/api/historian/tags/latest`의 `ts`와 현재 시각 차 | 99%의 측정에서 < 5 s | 계측 추가 필요(블랙박스 프로브) | — |
| SLO-08 | PTW 핵심 흐름 | `ptw-flow.js` 정상 종료 | 배포마다 100% | — | `checks` rate == 1 |

### 2.1 알람 규칙과 SLO의 관계

- `ApiErrorRateHigh`(5xx > 1%)는 오류 예산 0.5% 기준 **소진 속도(burn rate) 2배**에 해당한다. 5분 지속 조건은 단기 급증 탐지용이며, 운영 전환 후 다중 창 burn-rate 알람(1h·6h)으로 보강한다.
- `ApiLatencyP95High`·`ApiErrorRateHigh`는 Micrometer 메트릭(`http_server_requests_seconds_*`)을 쓰므로 **Spring 서비스(게이트웨이 포함)만** 직접 측정한다. Python AI 서비스는 게이트웨이 경유 지연으로 간접 측정하고, 서비스 자체 지연 히스토그램은 계측 보완 항목이다.
- Kafka·Connect·HiveMQ·Oracle·Timescale은 Prometheus 수집 대상이 아니다 → SLO-04·05·07과 Runbook 일일 점검으로 보완(ops/01 M-05).

## 3. 오류 예산 정책

| 항목 | 값 |
|---|---|
| 월 오류 예산(SLO-01·02, 99.5%) | 30일 × 24h × 0.5% = **216분** |
| 측정 주기 | 매주 월요일 주간 운영회의에서 Grafana `plantax-slo` 대시보드로 확인 |

| 예산 소진율 | 상태 | 조치 | 결정권자 |
|---|---|---|---|
| < 50% | 정상 | 기능 배포 정상 진행 | PL |
| 50~75% | 주의 | 배포 전 롤백 계획 필수, 주요 원인 Top3 분석 | PL |
| 75~100% | 경고 | 신규 기능 배포 중단, 안정화·신뢰성 작업만 허용 | 고객 IT 운영 책임자 |
| > 100% | 소진 | 다음 30일 창까지 배포 동결(보안 패치 제외), 사후 검토(Postmortem) 및 CR로 재발 방지 과제 등록 | 고객 PM |

- 단일 사건이 예산의 20%(43분)를 초과하면 소진율과 무관하게 Postmortem을 작성한다.
- 모델 승격(MLflow Staging → Production)은 "배포"로 간주한다.

## 4. SLA (파일럿 운영 기준 제안)

| 항목 | 약속 |
|---|---|
| 서비스 가용성 | 월 99.5% (SLO-01과 동일 — 파일럿 기간은 SLA = SLO, 정식 운영 시 SLA 99.0% / SLO 99.5%로 분리 제안) |
| 지원 시간 | 평일 09:00~18:00 (Sev1은 24×7 당직 연락) |

| 등급 | 정의 | 최초 응답 | 복구 목표 | 보고 |
|---|---|---|---|---|
| Sev1 | 안전 기능 영향(가스 경보·PTW 게이트 불가), 전체 중단, 데이터 유실 위험 | 15분 | **30분**(우회 포함) | 1시간 내 1차, 2영업일 내 Postmortem |
| Sev2 | 핵심 기능 불가(WO 자동 생성·AI 권고·실시간 트렌드) | 1시간 | 4시간 | 당일 |
| Sev3 | 우회 가능한 기능 오류 | 1영업일 | 5영업일 | 주간보고 |
| Sev4 | 문의·개선 | 2영업일 | 협의 | 월간 |

- **안전 원칙**: 시스템 장애 시에도 안전 판단은 현장 절차(종이 PTW·휴대용 가스측정기)로 즉시 전환한다. 시스템 가용성은 안전 기능의 대체 수단이 아니다.
- SLA 위반 시: 원인 보고서, 재발 방지 계획, 하자보수 기간 연장(1개월 단위) 협의.
