# Node-RED 현장 연계 프로토타입 (JavaScript)

`scada` 프로필에서 `http://localhost:1880`. 표준 플랫폼에 들어오기 전 단계의 **현장 장치·레거시 시스템 연계를 빠르게 검증**하는 용도다.

| 플로우 | 입력 | 처리 | 출력 |
|---|---|---|---|
| 가스 경광등 | `plantax/gas/+/+` (HiveMQ Edge Modbus 값 ×10 정수) | 공학단위 변환, §6.3 경보 기준으로 단계 판정, 단계가 바뀔 때만 명령 | `plantax/field/beacon/{detectorId}` (retain) |
| 레거시 LIMS | `POST /field/lims` CSV (`sample_id,sampled_at,t95_c`) | 표준 실험실 이벤트로 변환 | `plantax/field/lims` |

```powershell
curl.exe -X POST http://localhost:1880/field/lims -H "Content-Type: text/plain" --data-binary "sample_id,sampled_at,t95_c`nLIMS-9001,2026-12-17T09:00:00Z,171.4"
```
