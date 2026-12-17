# process-sim

PlantAX 가상 CDU(상압증류) 공정 시뮬레이터. 하나의 asyncio 프로세스에서 세 가지 인터페이스를 제공한다.

| 인터페이스 | 포트 | 내용 |
|---|---|---|
| REST (FastAPI) | 8100 | `/api/sim/*`, `/health`, `/metrics` (명세 §3.1) |
| gRPC | 50051 | `plantax.sim.v1.PlantSim` — `StreamTags`, `GetTagMeta` (GD-* 제외, 명세 §3.2) |
| Modbus TCP | 5020 | unit id 1, Holding Register 0–5 = GD-101/102 H2S·LEL·O2, UINT16 값×10 (명세 §3.3) |

물리 모델·태그 사전은 [인터페이스 명세 §2](../../docs/architecture/interface-spec.md)를 그대로 구현한다. 실시간 1초마다 스냅샷 1건, 내부 적분 dt = `timeScale` 시뮬레이션 초.

## 로컬 실행 (Python 3.14)

```powershell
cd sim/process-sim
py -3.14 -m venv .venv
.venv\Scripts\python -m pip install -e ".[dev]"
.venv\Scripts\python scripts/generate_proto.py
.venv\Scripts\python -m process_sim
```

`scripts/generate_proto.py`는 저장소 루트 `proto/plantsim/v1/plantsim.proto`로 gRPC 스텁을 `src/plantsim/v1/`에 생성한다(git 제외). proto 변경 시 다시 실행한다.

## 테스트

```powershell
.venv\Scripts\python -m pytest
```

물리식(펌프 열화·가열로·T95·바이패스·물질수지·계량기 고장·가스 누출·노이즈), REST, gRPC(인프로세스 서버), Modbus(레지스터 인코딩·TCP 읽기)를 검증한다.

## Docker

빌드 컨텍스트는 저장소 루트다(`proto/` 필요).

```powershell
docker build -f sim/process-sim/Dockerfile -t plantax/process-sim:dev .
docker run --rm -p 8100:8100 -p 50051:50051 -p 5020:5020 plantax/process-sim:dev
```

## 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| SIM_SEED | 42 | 노이즈 난수 시드(재현성) |
| SIM_TIME_SCALE | 60 | 실제 1초당 시뮬레이션 초(1–3600) |
| PORT (또는 REST_PORT) | 8100 | REST 포트 |
| GRPC_PORT | 50051 | gRPC 포트 |
| MODBUS_PORT | 5020 | Modbus TCP 포트 |
| SIM_HOST | 0.0.0.0 | 바인드 주소 |
| LOG_LEVEL | info | 로그 레벨 |

## 시나리오

```bash
curl -X POST localhost:8100/api/sim/time-scale -H 'content-type: application/json' -d '{"scale":600}'
curl -X POST localhost:8100/api/sim/scenarios/pump-degradation -H 'content-type: application/json' -d '{"durationSimHours":48}'
curl -X POST localhost:8100/api/sim/scenarios/pump-repair
curl -X POST localhost:8100/api/sim/setpoints -H 'content-type: application/json' -d '{"H-101.O2_SP":2.0}'
curl -X POST localhost:8100/api/sim/scenarios/bypass -H 'content-type: application/json' -d '{"active":true}'
curl -X POST localhost:8100/api/sim/scenarios/gas-leak -H 'content-type: application/json' -d '{"detectorId":"GD-101","gas":"H2S","peak":25,"durationSimMin":60}'
curl -X POST localhost:8100/api/sim/scenarios/meter-fault -H 'content-type: application/json' -d '{"active":true}'
curl -X POST localhost:8100/api/sim/reset
curl localhost:8100/api/sim/lab/latest
```

| 시나리오 | 동작 |
|---|---|
| pump-degradation | d가 `durationSimHours` 동안 0→1 선형 증가, f(d)=0.3d+0.7d³. d=0.375에서 VIB≈2.76, d=1에서 트립(VIB 7.1 유지, P-101.FLOW·FEED_FLOW 0) |
| pump-repair | d=0, 트립 해제 |
| setpoints | `H-101.O2_SP`(O2 1차 지연, τ=10 sim min), `C-101.FEED_SP`. O2 4→2에서 연료 약 3.7% 절감 |
| bypass | 30 sim min 램프로 FEED 450→380, TOP_TEMP +3, NAPHTHA_DRAW_TEMP +4, REFLUX_RATIO −0.15, 나프타 −1.0%p·경유 +0.8%p(차이 0.2%p는 잔사유) |
| gas-leak | 5 sim min 상승 → 유지 → 5 sim min 감소(총 `durationSimMin`). 가연성 가스·H2S는 해당 감지기 O2를 희석, `gas:"O2"`는 O2 값을 peak로 직접 변경 |
| meter-fault | RESID_FLOW 지시값 +6% (물질수지 ±2% 경보 유발) |
| reset | 시나리오 해제, 설정값·공정 상태 초기화(시뮬레이션 시계·실험실 이력은 유지) |

실험실 T95 시료는 시뮬레이션 시각 0h부터 4h마다 1건(`LAB-000001`…).
