# PlantAX Console (console-web)

울산 CDU-1 운영 콘솔. React 19 + Vite 8 SPA로, 계약 문서 `docs/architecture/interface-spec.md`의 REST(§7–§8)·STOMP(§7.1)·보안(§9)·런타임 설정(§12)을 그대로 따릅니다.

| 화면 | 경로 | 화면 | 경로 |
|---|---|---|---|
| UI-01 종합 현황 | `/` | UI-06 가스·PPE | `/gas-ppe` |
| UI-02 P&ID + 트렌드 | `/pid` | UI-07 소프트센서 | `/soft-sensor` |
| UI-03 설비 건전성 | `/assets` | UI-08 에너지 최적화 | `/energy` |
| UI-04 작업오더 | `/work-orders` | UI-09 안전 AI 어시스턴트 | `/assistant` |
| UI-05 작업허가(PTW) | `/permits` | UI-10 디지털트윈 임베드 | `/twin` |
| UI-11 모델 운영 | `/model-ops` | 시뮬레이터 제어 | `/simulator` |

## 실행

```bash
npm ci
npm run dev        # http://localhost:5173, /api·/ws → http://localhost:8080 프록시 (PLANTAX_GATEWAY로 변경)
npm run dev:mock   # 백엔드 없이 MSW 목 + 가짜 STOMP 스트림 (인증 비활성)
```

## 품질 검사

```bash
npm run typecheck  # TypeScript 7.0.2 (네이티브 tsc)
npm run lint       # ESLint 10 + typescript-eslint (TypeScript 6.0.3 기반)
npm test           # Vitest + Testing Library (MSW node 서버)
npm run build      # typecheck + 프로덕션 빌드 → dist/
npx playwright install chromium && npm run e2e   # 목 모드 빌드 후 vite preview(4173)에서 E2E
```

## 런타임 설정

`index.html`이 번들보다 먼저 `/config.js`(`window.__PLANTAX_CONFIG__`)를 읽습니다. 기본값은 `public/config.js`이며, 컨테이너 시작 시 환경변수로 다시 생성됩니다.

| 변수 | 기본값 |
|---|---|
| `API_BASE_URL` | `http://localhost:8080` |
| `WS_URL` | `ws://localhost:8080/ws` |
| `AUTH_ENABLED` | `true` (`false`면 익명 개발 모드, 상단에서 역할 전환) |
| `OIDC_AUTHORITY` / `OIDC_CLIENT_ID` | `http://localhost:8180/realms/plantax` / `plantax-web` |
| `GRAFANA_URL` `CAMUNDA_URL` `IGNITION_URL` `TWIN_URL` `MOBILE_URL` | 로컬 포트 3300/8090/8088/3001/3002 |

인증이 켜져 있으면 Keycloak에 Authorization Code + PKCE로 로그인하고, 액세스 토큰을 REST `Authorization` 헤더와 STOMP CONNECT 헤더에 실어 보냅니다. 승인·반려 같은 버튼은 §9 역할 매트릭스에 따라 보이거나 숨겨집니다.

## Docker

```bash
docker build -t plantax/console-web web/console-web
docker run -p 3000:80 -e AUTH_ENABLED=false plantax/console-web
```

nginx 1.30이 SPA 히스토리 폴백으로 서빙하고, `/config.js`는 캐시하지 않으며, `/healthz`로 헬스체크를 제공합니다.
