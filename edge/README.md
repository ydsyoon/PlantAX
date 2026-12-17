# edge — OT 수집 계층 (C# / .NET 11)

```
process-sim ──gRPC StreamTags──▶ plant-sim-opcua ──OPC UA──▶ edge-collector ──Sparkplug B(JSON)/MQTT 5──▶ hivemq
     │                          (opc.tcp://:4840/plantax)    (Store&Forward SQLite)
     └──Modbus TCP :5020──▶ hivemq-edge ──MQTT 브리지 plantax/gas/#──▶ hivemq
```

| 디렉터리 | 내용 |
|---|---|
| `plant-sim-opcua/` | OPC UA 서버(OPC Foundation .NET Standard 2.0.4). `Objects/ULSAN/CDU/CDU-1/{C-101,H-101,P-101}/{측정명}`, NodeId = 태그 ID, EngineeringUnits·EURange·Description. gRPC 끊김 시 `UncertainLastUsableValue` + 지수 백오프 재연결. `:8111/health`, `/metrics` |
| `edge-collector/` | OPC UA 클라이언트(CDU-1 하위 자동 Browse, 1000 ms 구독, 태그별 Deadband) → Sparkplug B NBIRTH/NDEATH(LWT)/DBIRTH/DDATA(1초 배치, seq 0–255), NCMD Rebirth. MQTT 끊김 시 SQLite 버퍼(24 h / 500만 행) 후 시간순 `"historical": true` 재전송. `:8110/health`, `/metrics` |
| `hivemq-edge/` | HiveMQ Edge Modbus 어댑터 + 브리지 설정([README](hivemq-edge/README.md)) |
| `tests/` | xUnit v3 테스트(가짜 gRPC process-sim, 인프로세스 OPC UA 서버·클라이언트, 가짜 MQTT 전송) |

## 빌드·테스트

```bash
cd edge
dotnet build PlantAX.Edge.slnx
dotnet test --solution PlantAX.Edge.slnx
```

`global.json`이 Microsoft.Testing.Platform 러너를 지정하므로 `dotnet test`는 `--solution`/`--project` 형식으로 실행한다. Docker·브로커 없이 모두 로컬에서 실행된다.

## 컨테이너

빌드 컨텍스트는 저장소 루트다(`proto/` 필요).

```bash
docker build -f edge/plant-sim-opcua/Dockerfile -t plantax/plant-sim-opcua:dev .
docker build -f edge/edge-collector/Dockerfile -t plantax/edge-collector:dev .
```

비루트(`$APP_UID`) 실행, PKI는 `/app/pki`, 버퍼는 `/data/buffer.db`(볼륨).

## 환경 변수

| 서비스 | 변수 | 기본값 |
|---|---|---|
| plant-sim-opcua | `SIM_GRPC` | `process-sim:50051` |
| | `OPCUA_ADVERTISED_HOST` / `OPCUA_PORT` | `plant-sim-opcua` / `4840` |
| | `HEALTH_PORT` | `8111` |
| | `SIM_STREAM_INTERVAL_MS` | `1000` |
| | `OPCUA_PKI_ROOT` | `/app/pki` |
| edge-collector | `OPCUA_ENDPOINT` | `opc.tcp://plant-sim-opcua:4840/plantax` |
| | `OPCUA_SECURITY_MODE` | `SignAndEncrypt` (`Sign`, `None` 가능, 정책 Basic256Sha256) |
| | `MQTT_HOST` / `MQTT_PORT` / `MQTT_CLIENT_ID` | `hivemq` / `1883` / `edge-01` |
| | `SPARKPLUG_GROUP` / `SPARKPLUG_EDGE_NODE` / `SPARKPLUG_DEVICE` | `ULSAN` / `edge-01` / `CDU` |
| | `BUFFER_PATH` / `BUFFER_MAX_HOURS` / `BUFFER_MAX_ROWS` | `/data/buffer.db` / `24` / `5000000` |
| | `Deadband__{태그}` (예: `Deadband__P-101.VIB=0.05`) | 없음(값이 바뀌면 전송) |
| | `HEALTH_PORT` | `8110` |

## 설계 메모

- 시뮬레이터 시계는 OPC UA 변수 `CDU-1.SIM_CLOCK_H`(CDU-1 바로 아래)로 노출하고, 수집기는 이를 Sparkplug 최상위 `simClockH`로만 싣는다(metrics 제외).
- EngineeringUnits: DisplayName = `uom`, Description = 단위 문자열. 수집기는 Description을 DBIRTH `properties.unit`으로 사용한다.
- OPC UA 연결이 끊기면 모든 태그를 `BAD`로 한 번 발행하고, 재연결 후 구독 값으로 복구한다. MQTT 재연결마다 bdSeq를 올리고 NBIRTH(seq 0) → DBIRTH → 버퍼 재전송 → 실시간 DDATA 순으로 보낸다.
- 개발·시연 모드 보안 절충([ADR-0011](../docs/adr/0011-dev-mode-security-tradeoffs.md) #1): OPC UA 서버는 SecurityPolicy None을 허용하고 익명 로그인을 받으며, 서버·클라이언트 모두 상대 인증서를 자동 신뢰한다(인증서는 최초 기동 시 자체 서명 생성). 운영 전환 시 Basic256Sha256 SignAndEncrypt 전용·수동 신뢰 등록으로 바꾼다.
