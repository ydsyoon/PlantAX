# PlantAX twin-web (UI-10 3D 디지털 트윈)

CDU(C-101 상압탑, H-101 가열로, P-101/P-101B 펌프, GD-101/102 가스감지기)를 React Three Fiber로 렌더링하고 STOMP 실시간 태그·이벤트에 바인딩한 3D 트윈 뷰어입니다.

## 실행

```bash
npm ci
npm run dev            # http://localhost:5174  (/api, /ws → http://localhost:8080 프록시)
PLANTAX_GATEWAY=http://host:8080 npm run dev   # 프록시 대상 변경
```

- 기본 `public/config.js` 는 `mock: true` 입니다. 백엔드 없이 모의 플랜트(펌프 열화·가스 누출 시나리오, 1초 틱)로 동작합니다.
- 실 백엔드 연결: `http://localhost:5174/?mock=0` 또는 `config.js` 의 `mock: false`. `authEnabled: true` 이면 Keycloak `plantax-web` 클라이언트로 PKCE 로그인합니다.
- `?stats=1` 로 FPS·draw call·태그 지연(HUD)을 운영 빌드에서도 확인할 수 있습니다.
- `?autorotate=1` 로 시작하면 카메라가 공정 주위를 자동 회전합니다(관제실 대형 화면용). 툴바의 「자동 회전」으로도 켜고 끕니다.
- `?tour=1` 로 시작하거나 툴바의 「설비 투어」를 누르면 전경 → C-101 → H-101 → P-101 → GD-101 순으로 카메라가 1.6초 동안 부드럽게 이동하며 각 설비를 선회하고 상세 패널을 엽니다(한 바퀴 26초, 반복). 설비 버튼이나 「시점 초기화」를 누르면 투어가 멈춥니다.

## 기능

- 3D 장면: 트레이·플랫폼·사다리를 갖춘 C-101, 굴뚝 포함 H-101, 모터 포함 P-101/B, 배관·제품 런다운 라인, 감지기(`/api/she/gas/detectors` 좌표)
- `public/models/cdu.glb`(`npm run build:glb`, GLTFExporter) 를 drei `useGLTF` 로 로드, 실패 시 절차적 모델로 대체
- `/topic/tags` → 태그 오버레이, ANOMALY 이벤트·`/api/asset/equipment` 건전성 → 설비 색상, FIRST/SECOND 경보 → 감지기 펄스, FUEL_FLOW → 화염 강도
- 설비 클릭 → 측면 패널(태그, 건전성, RUL, 진행 중 WO/PTW, 콘솔 링크), Esc 닫기, 키보드 포커스 버튼
- 알람 히트맵 토글, X-ray(트레이 표시), 시점 초기화
- What-if: O2 슬라이더 → `POST /api/ai/energy/optimize`, 펌프 열화 곡선, OPERATOR/ADMIN 은 `POST /api/sim/setpoints` 로 적용
- frameloop `demand` + 애니메이션 필요 시에만 `always`, 인스턴싱/머티리얼 병합

## 검증

```bash
npm run typecheck   # TypeScript 7.0.2 (typescript-native 별칭)
npm run typecheck:ts6
npm run lint
npm test
npm run build
```

## 컨테이너

```bash
docker build -t plantax/twin-web:dev .
docker run -p 3001:80 -e PLANTAX_API_BASE_URL=http://localhost:8080 plantax/twin-web:dev
```

시작 시 `/config.js` 를 환경변수로 렌더링합니다: `PLANTAX_API_BASE_URL`, `PLANTAX_WS_URL`, `PLANTAX_AUTH_ENABLED`(기본 true), `PLANTAX_MOCK`(기본 false), `PLANTAX_DEV_ROLES`, `PLANTAX_OIDC_AUTHORITY`, `PLANTAX_OIDC_CLIENT_ID`, `PLANTAX_LINK_CONSOLE|GRAFANA|CAMUNDA|IGNITION|TWIN|MOBILE`.
