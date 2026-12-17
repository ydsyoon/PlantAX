# 02. AI/DT 과제 발굴 캔버스

> 가상 고객 "울산 ○○에너지 정유공장" 시나리오. 2027-01-05~07 현장 인터뷰(운전팀 CDU 반장, 정비팀 회전기기 파트장, 안전팀 PTW 담당) 결과를 가정해 정리했다. 태그·API는 [interface-spec](../architecture/interface-spec.md) 기준.

## 1. 평가 기준

| 축 | 항목(가중치) | 척도 |
|---|---|---|
| 가치(Value) | 재무효과(40%) · 안전 영향(35%) · 확산성(25%) | 1~5 → 0~1 정규화 |
| 실현가능성(Feasibility) | 데이터 가용성(40%) · 기술 성숙도(30%) · 현업 수용성(30%) | 1~5 → 0~1 정규화 |

## 2. 과제별 캔버스

### T1. 회전기기 예지보전

| 항목 | 내용 |
|---|---|
| Pain | P-101 원유 이송펌프 베어링 고장 시 CDU 감산. 정기점검 사이 열화를 놓침 |
| 사용자 | 정비원(mt1), 운전원(op1) |
| 데이터 | `P-101.VIB`(mm/s), `P-101.BRG_TEMP`, `P-101.CURRENT`, `P-101.FLOW`, `P-101.DISCH_PRESS` 1초 → `plant.tag.raw`; 과거 WO·고장 이력(asset-svc 시드) |
| 데이터 진단 | 시뮬레이터 열화 모델 f(d)=0.3d+0.7d³, 48 sim h 고장. 실 현장은 진동 센서 설치율 확인 필요(리스크 R-01) |
| 모델 | LSTM-AutoEncoder 재구성 오차 + Isolation Forest 앙상블, 태그별 기여도, VIB 추세 외삽 RUL |
| 출력·업무 연계 | `asset.anomaly`(WARNING/CRITICAL) → asset-svc가 PDM WO DRAFT 자동 생성(P2, CRITICAL은 P1) → 정비원 승인 |
| KPI | **고장 리드타임 ≥ 24h**(설계 기준점: 고장 30 sim h 전 d=0.375, VIB≈2.76), 오경보 ≤ 1건/주 |
| 가치 / 실현성 | 0.85 / 0.80 |

### T2. 품질 소프트센서 (나프타 T95)

| 항목 | 내용 |
|---|---|
| Pain | 실험실 분석 4~8시간 지연, 바이패스·부하 변경 시 품질 이탈을 늦게 인지 |
| 사용자 | 운전원, 생산기획 |
| 데이터 | `C-101.TOP_TEMP`, `NAPHTHA_DRAW_TEMP`, `REFLUX_RATIO`, `FEED_FLOW` 등 C-101 프로파일 태그, 실험실 T95(4 sim h마다 1건, `/api/sim/lab`) |
| 모델 | LightGBM + SHAP(TreeExplainer), 분위수 회귀 신뢰구간 |
| 출력·업무 연계 | `prod.softsensor` 10초 → production-svc 오차 추적, MAPE > 3% 시 `SOFTSENSOR_RETRAIN` 이벤트 → Airflow 재학습 |
| KPI | **MAPE ≤ 3%**, R² ≥ 0.9(모델 평가서 목표) |
| 가치 / 실현성 | 0.60 / 0.85 |

### T3. 가열로 에너지 최적화

| 항목 | 내용 |
|---|---|
| Pain | O2 4% 과잉공기 관행, 최적점 근거 부족 |
| 사용자 | 운전원, 에너지 담당, 안전관리자(MOC 승인) |
| 데이터 | `H-101.O2`, `FUEL_FLOW`, `FLUE_TEMP`, `CO`, `EFFICIENCY`, `C-101.FEED_FLOW` |
| 모델 | 효율 회귀 g(O2, FLUE_TEMP) + SciPy/Pyomo 제약 최적화(CO ≤ 100 ppm, O2 ≥ 1.5%) |
| 출력·업무 연계 | `/api/ai/energy/recommendation`(권장 O2 2.0%, 절감 3.7%, 559만 원/일) → MOC(SETPOINT) 신청·승인 → 설정값 반영 |
| KPI | **연료 원단위 3~5% 절감**, CO 제약 위반 0건 |
| 가치 / 실현성 | 0.90 / 0.75 |

### T4. 디지털 PTW + 안전문서 RAG

| 항목 | 내용 |
|---|---|
| Pain | 종이 허가서·가스측정 기록, 위험성평가 작성 시간, 가스측정 유효시간 관리 불가 |
| 사용자 | 정비원(신청), 안전관리자(위험성평가 확정), 허가권자(승인) |
| 데이터 | SOP·MSDS·사고사례 13건(`ai/rag/corpus`, 가상), 가스측정값, LOTO 포인트, 설비·WO |
| 모델 | LangGraph retrieve→rerank→generate→verify_citations, Ollama `qwen3:1.7b`, 추출형 폴백 |
| 출력·업무 연계 | 위험성평가 초안(hazards/controls/requiredPpe + 출처) → 가스측정 게이트(H2S < 10 ppm, LEL < 10%·HOT < 1%, O2 19.5~23.5%) → LOTO → 승인(2시간 유효, SIMOPS 검사) |
| KPI | **처리시간 60% 단축**, **가스측정 누락 0건**, RAG hit rate@4 ≥ 0.85(평가셋 20문항) |
| 가치 / 실현성 | 0.95 / 0.70 |

### T5. PPE 비전 감시

| 항목 | 내용 |
|---|---|
| Pain | 순찰 인력 한계, 반복 위반 구역 파악 불가 |
| 사용자 | 안전관리자 |
| 데이터 | CCTV 샘플 이미지(결정적 샘플), Label Studio 라벨 |
| 모델 | YOLO26 사람 탐지 + 머리 영역 안전모 판별(파인튜닝 가중치 또는 HSV 휴리스틱) |
| 출력·업무 연계 | `plantax/vision/ppe/{cameraId}` → `she.ppe.violation` → she-svc 이벤트·히트맵 |
| KPI | mAP50 ≥ 0.80(목표 제안값), 오탐 시 스냅샷 확인 |
| 가치 / 실현성 | 0.55 / 0.55 |

### T6. OT/IT 데이터 플랫폼 + 웹 디지털트윈

| 항목 | 내용 |
|---|---|
| Pain | DCS·Historian·Excel 분산, 과제마다 데이터 수작업 추출 |
| 사용자 | 전 사용자, IT·OT 운영 |
| 데이터 | OPC UA 태그 25종 + 가스 Modbus 6종(spec §2) |
| 기술 | OPC UA → C# 엣지(Sparkplug, S&F 24h) → HiveMQ → Confluent MQTT Source → Kafka → TimescaleDB; Ignition HMI; Three.js 트윈 |
| KPI | 1초 주기 적재, 복구 후 `gapsOver5s` 기준선 대비 증가 0, 트윈 지연 < 1 s |
| 가치 / 실현성 | 0.75 / 0.65 (기반 과제 — 단독 가치보다 T1~T5 가능화) |

## 3. 우선순위 매트릭스

```mermaid
quadrantChart
  title AI/DT Opportunity Matrix (Value vs Feasibility)
  x-axis Low Feasibility --> High Feasibility
  y-axis Low Value --> High Value
  quadrant-1 Do First
  quadrant-2 Strategic Bet
  quadrant-3 Defer
  quadrant-4 Quick Win
  T1 Predictive Maintenance: [0.80, 0.85]
  T2 Soft Sensor: [0.85, 0.60]
  T3 Heater Energy: [0.75, 0.90]
  T4 Digital PTW and RAG: [0.70, 0.95]
  T5 PPE Vision: [0.55, 0.55]
  T6 Data Platform and Twin: [0.65, 0.75]
```

| 사분면 | 과제 | 추진 방식 |
|---|---|---|
| Do First | T1, T3, T4, T6 | PoC 핵심. T6는 M1(2027-02-04) 선행 |
| Quick Win | T2 | 데이터 확보 용이, 구축 2주차에 조기 성과로 공유 |
| Strategic Bet | — | |
| Defer 경계 | T5 | PoC에서는 샘플 영상 기반 기능 검증까지, 실 CCTV 연계는 파일럿 단계(개인정보 영향평가 선행) |

## 4. 과제 선정 결과

- PoC 범위: T1~T6 전체(T5는 기능 검증 수준). 일정·인력 제약 시 축소 우선순위: T5 → T2 → (T6 트윈 What-if).
- 의사결정: 2027-01-08 제안 승인 게이트(G0)에서 고객 PM 승인(가정).
