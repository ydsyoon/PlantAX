# ai-softsensor (:8202) — 나프타 T95 품질 소프트센서

C-101 상압탑 프로파일 태그 11개로 나프타 95% 증류점(T95, °C)을 실시간 추정한다. LightGBM 4.7 점추정 + 분위수 회귀(5%/95%)에 컨포멀 보정을 더해 90% 신뢰구간을 만들고, SHAP TreeExplainer로 상위 5개 기여 태그를 함께 낸다. 계약: [interface-spec §6.4, §8.2](../../docs/architecture/interface-spec.md).

## 동작
- `plant.tag.raw`(Sparkplug JSON) → 태그 캐시. Kafka가 없으면 `SIM_URL/api/sim/snapshot`을 5초마다 폴링한다.
- 실시간 10초(`PLANTAX_SOFTSENSOR_INTERVAL_S`)마다 캐시 기준으로 추정해 `prod.softsensor`(키 `CDU-1`)에 발행한다. 특징 태그가 80% 이상 있어야 발행하고, 빠진 태그는 학습 중앙값으로 채운다.
- 시작 시 모델이 없으면 합성 데이터로 학습(1초 미만)한 뒤 MLflow `softsensor-t95`에 등록한다.

## API
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | /api/ai/softsensor/latest | 최신 `prod.softsensor` 페이로드(없으면 404 `NO_DATA`) |
| POST | /api/ai/softsensor/predict | `{"values":{...}}` → `{"value","ciLo","ciHi","shap",...}` |
| GET | /api/ai/softsensor/status | 버전·MAPE 등 |
| POST | /api/ai/softsensor/train | `{"promote":true,"seed":null}` 재학습 + MLflow |
| POST | /api/ai/softsensor/promote | (추가) 후보 승격 |
| GET | /api/ai/softsensor/history, /reference-profile | (추가) 추정 이력, 드리프트 기준 분포 |

## 실행
```bash
cd ai && common/.venv/Scripts/python -m pip install -e common -e softsensor
common/.venv/Scripts/python -m plantax_softsensor        # :8202
cd softsensor && ../common/.venv/Scripts/python -m pytest -q
docker build -f ai/softsensor/Dockerfile -t plantax/ai-softsensor ai
```
