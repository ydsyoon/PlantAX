# PlantAX SCADA/HMI — Ignition 8.3 (L2 운전원 HMI)

Inductive Automation **Ignition 8.3.11**을 CDU-1의 L2 운전원 HMI로 사용한다. 게이트웨이 설정과 Perspective 프로젝트는 8.3의 **파일 기반 설정(resource collection)** 으로 git에 보관하고, compose가 이 폴더를 그대로 마운트하므로 빈 볼륨에서도 같은 화면이 재현된다.

![개요 화면(펌프 고장 시나리오)](docs/overview-pump-fault.jpg)

## 1. 구성 내용

| 구분 | 이름 | 내용 |
|---|---|---|
| OPC UA 연결 | `PlantSim` | `opc.tcp://plant-sim-opcua:4840/plantax`, 익명, SecurityPolicy/Mode `None`, 읽기 전용 |
| 시크릿 공급자 | `plantax-files` | 파일 기반(Secrets Management). OPC UA 클라이언트 키스토어 비밀번호를 `/run/secrets/opcua-client-keystore-password`에서 읽음 |
| 히스토리언 | `PlantHistorian` | 8.3 **Core Historian**(내장 QuestDB). 일 단위 파티션, 30일 보존(PRUNE) |
| 태그 공급자 | `default` | `CDU-1/{C-101,H-101,P-101}/<측정명>` 25개 + `CDU-1/SIM_CLOCK_H`. 가스(GD-*)는 명세상 OPC UA에 없으므로 제외 |
| Perspective 프로젝트 | `PlantAX_HMI` | 개요(`/`), P-101 상세(`/p101`), 알람(`/alarms`) |

### 태그
- OPC 아이템 경로는 네임스페이스 URI 형식 `nsu=urn:plantax:sim;s=<태그ID>`(예: `nsu=urn:plantax:sim;s=P-101.VIB`)를 사용한다. 네임스페이스 인덱스가 바뀌어도 바인딩이 깨지지 않는다.
- 모든 태그에 공학단위(`engUnit`), 표시 범위(`engLow/engHigh`), 설명(`documentation`)이 들어 있다.
- 이력 저장(`historyEnabled`, `PlantHistorian`): C-101 FEED_FLOW·TOP_TEMP·TOP_PRESS, H-101 OUTLET_TEMP·FUEL_FLOW·O2·CO·EFFICIENCY, P-101 FLOW·VIB·BRG_TEMP·CURRENT.

### 알람

| 태그 | 알람 | 조건 | 우선순위 |
|---|---|---|---|
| CDU-1/P-101/VIB | VIB_HI | > 4.5 mm/s | Medium(경고) |
| CDU-1/P-101/VIB | VIB_HIHI | > 7.1 mm/s | Critical(고장) |
| CDU-1/P-101/BRG_TEMP | BRG_TEMP_HI | > 80 °C | High |
| CDU-1/H-101/CO | CO_HI | > 100 ppm | High |
| CDU-1/H-101/O2 | O2_LO | < 1.5 % | High |
| CDU-1/C-101/TOP_PRESS | TOP_PRESS_HI | > 1.4 kg/cm²g | High |

노이즈(σ≈0.05)로 인한 채터링을 막기 위해 각 알람에 데드밴드를 두었다(VIB 0.2 등).

### 화면
- **개요**: P-101 → H-101 → C-101 흐름을 단순 P&ID 형태로 배치. 정상은 회색(고성능 HMI 원칙), 경고는 황색, 위험은 적색, 통신 불량(Bad 품질)은 `?`와 진회색으로 표시. 펌프 심볼은 `running/stopped/faulted` 상태가 바뀐다. 값 카드는 재사용 뷰 `Components/TagValue`(파라미터: 태그 경로·라벨·상하한)로 만들었다.
- **P-101 상세**: 상태 카드 + **Perspective Power Chart**(VIB/BRG_TEMP/CURRENT, 최근 15분 실시간, 축 3개). 펜 경로는 게이트웨이 이름이 들어가지 않는 `histprov:PlantHistorian:/prov:default:/tag:CDU-1/P-101/VIB` 형식이라 게이트웨이 이름이 바뀌어도 동작한다.
- **알람**: Alarm Status Table(확인·보류 가능).

| P-101 상세 | 알람 |
|---|---|
| ![P-101](docs/p101-detail-powerchart.jpg) | ![알람](docs/alarms-active.jpg) |

스크린샷은 `pump-degradation`(48 sim h)과 `H-101.O2_SP=1.0`을 시간 배율 3600으로 돌려 캡처했다.

## 2. 실행

```powershell
cd infra/compose
docker compose -p plantax --profile core up -d process-sim plant-sim-opcua
docker compose -p plantax --profile scada up -d ignition
```

- 게이트웨이: http://localhost:8088 (최초 기동 약 1분)
- HMI: http://localhost:8088/data/perspective/client/PlantAX_HMI (로그인 불필요)
- 관리자 로그인: `admin` / `IGNITION_ADMIN_PASSWORD`(기본 `plantax`). 운영 환경이 아니므로 기본값을 그대로 두었으며, 바꾸려면 볼륨을 새로 만들기 전에 환경 변수를 지정한다.
- Designer: 게이트웨이 홈의 **Launch Designer**에서 Designer Launcher를 내려받아 `http://localhost:8088`에 연결.

### 트라이얼 모드
라이선스 없이 **트라이얼 모드**로 모든 모듈(Perspective, Core Historian, OPC UA 등)을 개발·테스트 용도로 무기한 무료 사용할 수 있다. 단, **2시간마다 트라이얼이 만료**되어 태그 실행·클라이언트 세션이 멈추므로, 관리자로 로그인해 게이트웨이 웹 UI의 트라이얼 배너에서 트라이얼을 재설정하면 다시 2시간을 얻는다(남은 시간은 `GET /data/api/v1/gateway-info`의 `license` 항목과 Perspective 클라이언트 상태 패널에도 표시). 설정·이력은 그대로 유지된다.

## 3. 설정을 코드로 관리하는 방식

```
scada/ignition/
├─ config/resources/external/          → /usr/local/bin/ignition/data/config/resources/external
│  ├─ config-mode.json                 ("External" 컬렉션 정의, 부모 system)
│  ├─ ignition/opc-connection/PlantSim/
│  ├─ ignition/secret-provider/plantax-files/
│  ├─ ignition/tag-definition/default/CDU-1/{C-101,H-101,P-101}/tags.json
│  └─ com.inductiveautomation.historian/historian-provider/PlantHistorian/
├─ projects/                           → /usr/local/bin/ignition/data/projects
│  └─ PlantAX_HMI/com.inductiveautomation.perspective/{views,page-config,session-props}
├─ secrets/opcua-client-keystore-password.txt → /run/secrets/opcua-client-keystore-password (ro)
├─ tags/plantax-cdu1-tags.json         (Designer/REST로 가져올 수 있는 태그 export 사본)
├─ docs/                               (스크린샷)
└─ sync.ps1
```

Ignition 8.3은 설정을 `data/config/resources/<컬렉션>/<모듈>/<타입>/<이름>/{config.json,resource.json}` 파일로 저장하고 컬렉션이 `local → core → external → system` 순으로 상속된다. 이 저장소는 **external 컬렉션**을 git 폴더로 바인드 마운트한다.

- **빈 볼륨에서 시작**: 게이트웨이가 external 컬렉션과 프로젝트 폴더를 읽어 OPC 연결·히스토리언·태그·화면을 그대로 만든다(별도 import 단계 없음). 새 볼륨으로 띄운 임시 게이트웨이에서 값·이력·알람 표시까지 확인했다.
- **태그 편집(Designer 또는 REST)**: external에 정의된 태그는 external에 다시 저장되므로 `config/resources/external/.../tags.json`이 바로 바뀐다 → `git diff`로 확인 후 커밋.
- **화면 편집(Designer)**: `projects/`가 바인드 마운트되어 저장 즉시 `projects/PlantAX_HMI/...`의 `view.json`이 바뀐다. 게이트웨이가 만드는 `projects/.resources/` 캐시는 `.gitignore` 처리했다.
- **게이트웨이 웹 UI에서 연결·히스토리언 등을 수정**: 8.3은 external 컬렉션에 직접 쓰지 않고 `core`에 오버라이드를 만든다. `sync.ps1 pull -RemoveCoreCopy`로 core 오버라이드를 저장소로 가져오고 core 사본을 지운다.
- **git pull 후 반영**: `sync.ps1 scan`(API 토큰이 있으면 `/data/api/v1/scan/config`·`scan/projects`, 없으면 컨테이너 재시작).

### sync.ps1

```powershell
$env:IGNITION_API_TOKEN = '<이름>:<키>'
./scada/ignition/sync.ps1 status
./scada/ignition/sync.ps1 scan
./scada/ignition/sync.ps1 pull -RemoveCoreCopy
./scada/ignition/sync.ps1 push
```

| 동작 | 설명 |
|---|---|
| `status` | 컨테이너 상태, 바인드 마운트 여부, `PlantSim` 연결 상태·컬렉션, 프로젝트 목록 |
| `scan` | 파일 시스템 재스캔 요청(토큰 없으면 재시작) |
| `pull` | 관리 대상 리소스의 core 오버라이드를 저장소 external 폴더에 덮어씀. 바인드 마운트가 없는 컨테이너라면 external·프로젝트를 통째로 내려받음 |
| `push` | 바인드 마운트가 없는 컨테이너에 external 컬렉션과 프로젝트를 `docker cp`로 넣고 재스캔 |

### REST API 토큰 만들기(선택)
8.3 게이트웨이 API(`/openapi`에 명세)는 API 토큰이 필요하다. 토큰은 비밀이므로 저장소에 넣지 않는다.
1. 보안 레벨에 `Automation/ConfigAsCode`를 추가하고(`ignition/security-levels`), 게이트웨이 Read/Write 권한(`ignition/security-properties`의 `readPermissions`·`writePermissions`, AnyOf)에 이 레벨을 추가한다. 기본 `Authenticated/Roles/Administrator`는 토큰에 부여할 수 없다(게이트웨이 경고: *cannot be granted via config*).
2. API 키를 만들고(`POST /data/api/v1/api-token/generate`로 키·해시 생성 → `POST /data/api/v1/resources/ignition/api-token`에 `tokenHash`와 레벨 `Automation/ConfigAsCode` 지정) `<키 이름>:<키>`를 `IGNITION_API_TOKEN`으로 사용한다.
3. 요청 헤더는 `X-Ignition-API-Token: <키 이름>:<키>`.

위 1·2는 게이트웨이 웹 UI(보안 설정 화면)에서 해도 되고, 관리자 웹 세션에서 `GET /data/app/session`의 `csrfToken`을 `X-CSRF-Token` 헤더로 붙여 같은 REST 호출을 해도 된다. 개발용 게이트웨이(`ignition-data` 볼륨)에는 `plantax-iac` 키가 이미 만들어져 있다.

## 4. 보안 관련 결정
- **SecurityPolicy None + 익명**: `plant-sim-opcua`는 compose 내부 네트워크에서만 접근되는 시뮬레이터이고 쓰기 대상이 없는 읽기 전용 연결이므로(연결 `readOnly: true`) 인증서 교환 절차를 생략했다. 실제 현장에서는 `Basic256Sha256 + SignAndEncrypt`, 사용자 인증, 서버 인증서 신뢰 목록 관리로 바꾼다(서버는 Basic256Sha256도 지원).
- **키스토어 비밀번호 파일**: Ignition이 첫 기동 시 자동 생성하는 OPC UA 클라이언트 키스토어의 고정 기본 비밀번호다. 8.3의 Embedded 시크릿은 게이트웨이마다 다른 키로 암호화되어 이식이 안 되므로, 파일 시크릿 공급자로 참조해 새 볼륨에서도 연결이 되도록 했다. 외부 시스템 자격 증명은 아니다.
- 저장소에는 API 토큰, 사용자 DB, 키스토어, 내부 DB(`config.idb`), 인증서를 넣지 않았다(모두 `ignition-data` 볼륨에만 존재).

## 5. 한계
- 트라이얼은 2시간마다 리셋이 필요하다.
- 개요 화면은 1360×760 고정 좌표 레이아웃이라 모바일 반응형이 아니다.
- `sync.ps1 pull`은 core 오버라이드를 덮어쓰기만 하므로 웹 UI에서 리소스를 **삭제**한 경우는 저장소에서 직접 지워야 한다.
- `/api/sim/reset`은 시뮬레이션 시계(`SIM_CLOCK_H`)를 되돌리지 않는다.
