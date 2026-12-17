# HiveMQ Edge 2026.18 — 가스감지기 Modbus 수집

`config.xml`은 `infra/compose/compose.yaml`에서 `/opt/hivemq/conf/config.xml`로 읽기 전용 마운트된다.

| 구성 | 값 |
|---|---|
| Modbus TCP 어댑터 | `process-sim-gas-detectors` → `process-sim:5020`, unit id 1, Holding Register 0–5, `UINT_16`, 1000 ms 폴링, 무제한 재시도(`maxPollingErrorsBeforeRemoval=-1`) |
| 태그 → 토픽 | `GD-101.H2S` → `plantax/gas/GD-101/H2S` … `GD-102.O2` → `plantax/gas/GD-102/O2` (QoS 1, `includeTimestamp`·`includeTagNames` = true) |
| MQTT 브리지 | `plantax-enterprise` → `hivemq:1883`, 포워딩 `plantax/gas/#`, client id `hivemq-edge-01`, clean start false |
| 리스너 | MQTT 1883(호스트 1884), Admin UI 8080(호스트 8890) |

페이로드(interface-spec §5.2): `{"value":250,"timestamp":1765000000000,"tagName":"GD-101.H2S"}` — 물리값 = `value / 10`.

## 검증 방법

```bash
docker run --rm -p 1884:1883 -p 8890:8080 \
  -v "$PWD/edge/hivemq-edge/config.xml:/opt/hivemq/conf/config.xml:ro" \
  hivemq/hivemq-edge:2026.18
```

로그에 `Bridge 'plantax-enterprise' started successfully`, `Protocol-adapter 'process-sim-gas-detectors' started successfully`가 나와야 한다. process-sim/hivemq가 없으면 연결 재시도 로그만 남는다(스키마 오류 아님).
읽기 전용 마운트이므로 `config.xml is read only` 경고는 정상이며, UI에서 바꾼 설정은 재시작 시 사라진다.
