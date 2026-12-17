# ai-energy (:8203) — H-101 가열로 연소 최적화

배가스 O2·FLUE_TEMP로 열효율을 설명하는 회귀식 `η = g(O2, FLUE_TEMP)`과 CO 회귀식을 학습한다. 이 식으로 Pyomo 6.11 + HiGHS(highspy 1.16) LP 모델을 세워 CO ≤ 100 ppm, O2 ≥ 1.5% 제약 아래 효율이 최대인 O2 설정값을 찾는다. 계약: [interface-spec §8.3](../../docs/architecture/interface-spec.md).

## 모델
- 효율: `η = β0 + β1·(O2 − k)₊ + β2·((k − O2)₊)² + β3·(FLUE − FLUÊ(O2))`. 꺾임점 k는 격자 탐색으로 정한다(학습 결과 k ≈ 2.01).
- CO: `CO = γ0 + γ1·((kc − O2)₊)²`. CO 제약을 O2 하한으로 바꾸면 O2 ≥ kc − √((100 − γ0)/γ1) ≈ 1.62가 된다.
- 최적화: 오목 목적함수를 보조변수(u, s)와 s²의 접선 외근사 41개로 정확하게 LP로 바꿔 HiGHS(`appsi_highs`)로 푼다. 솔버를 쓸 수 없거나 계수 부호가 오목성을 깨면 SciPy `minimize_scalar(bounded)`로 넘어간다. 효율 최대화는 같은 열부하에서 연료 최소화와 같다.
- 권장 O2는 0.1 단위로 반올림한다(DCS 설정 분해능).

## 데이터·상태 소스
- 학습: `HISTORIAN_URL/api/historian/series`의 최근 7일 1분 데이터가 300행 이상이고 O2 폭이 1.0%p 이상이면 이 데이터를, 아니면 합성 O2 스윕(96 sim h)을 쓴다. 두 경우 모두 5행씩 평균해 측정 노이즈를 줄인다.
- 현재 상태: `HISTORIAN_URL/api/historian/tags/latest` → `SIM_URL/api/sim/snapshot` → 기본값(O2 4.0, 연료 9.65 t/h) 순으로 찾는다. 응답의 `source`에 어디서 가져왔는지 적는다.
- 경제성: 650,000 KRW/t, 3.15 tCO2/t. `krwPerDay`·`co2Tpd`는 표시값과 맞추려고 반올림한 `fuelTpd`로 계산한다.

## API
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/ai/energy/recommendation | 현재 상태 대비 권장값·절감액 |
| POST | /api/ai/energy/optimize | What-if `{"o2","fuelTph","flueTemp","feedTph"}` |
| GET | /api/ai/energy/status | 계수·지표·솔버 |
| POST | /api/ai/energy/train, /promote | 재학습(MLflow `heater-eff@N`), 후보 승격 |
| GET | /api/ai/energy/reference-profile | (추가) 드리프트 기준 분포 |

기본 상태(O2 4.0)의 응답: 권장 O2 2.0, 연료 9.65 → 9.30 t/h, 효율 88.6 → 92.0%, 절감 3.7%·8.5 t/d·5,525,000 KRW/d·26.8 tCO2/d.

## 실행
```bash
cd ai && common/.venv/Scripts/python -m pip install -e common -e energy
common/.venv/Scripts/python -m plantax_energy          # :8203
cd energy && ../common/.venv/Scripts/python -m pytest -q
docker build -f ai/energy/Dockerfile -t plantax/ai-energy ai
```
