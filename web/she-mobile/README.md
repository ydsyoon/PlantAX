# PlantAX she-mobile (M-01~03 현장 SHE PWA)

작업허가(PTW)·가스측정·LOTO·QR 설비조회를 위한 모바일 우선 React PWA 입니다. 오프라인에서 입력한 가스측정/LOTO 는 IndexedDB 대기열에 저장되었다가 연결 복구 시 자동 전송됩니다.

## 실행

```bash
npm ci
npm run dev        # http://localhost:5175  (/api, /ws → http://localhost:8080 프록시)
```

- 기본 `public/config.js` 는 `mock: true` 입니다. 상단에서 모의 사용자(역할)를 바꾸고 "오프라인 모의" 로 네트워크 단절을 재현할 수 있습니다.
- 실 백엔드: `?mock=0` 또는 `config.js` 의 `mock: false`. `authEnabled: true` 이면 Keycloak `plantax-web` PKCE 로그인 후 Bearer 토큰으로 호출합니다.

## 화면

- **M-01 작업허가**: 목록(진행 중/내 결재/전체), 상세(단계 표시, 위험성평가, 가스측정·LOTO 이력), 승인/반려(PERMIT_AUTHORITY), 위험성평가 확인(SAFETY_MANAGER), 신규 신청. 409 `GAS_TEST_REQUIRED` / `LOTO_REQUIRED` / `SIMOPS_CONFLICT` 는 코드와 원인을 강조 표시합니다.
- **M-02 가스측정**: H2S·LEL·O2·측정기·측정자 입력, 클라이언트 게이트 미리보기(화기작업 LEL < 1%), 서버 판정·위반 항목 표시. LOTO 격리점 입력.
- **M-03 QR 조회**: `BarcodeDetector` 지원 시 후면 카메라 스캔, 미지원 시 ID 직접 입력. 설비 상태·건전성·진행 중 WO/PTW.

## PWA / 오프라인

- vite-plugin-pwa 2 (`injectManifest`, `src/sw.ts`): 앱 셸 프리캐시, `GET /api/*`·`/config.js` network-first 캐시
- 가스측정/LOTO POST 는 오프라인·네트워크 오류 시 `plantax-she-offline` IndexedDB 에 저장 → 온라인 복귀, 30초 주기, Background Sync(`plantax-outbox`) 메시지로 재전송. 4xx 는 실패로 표시(재시도/삭제 가능)
- 아이콘: `npm run icons` (`scripts/generate-icons.mjs`)

## 검증

```bash
npm run typecheck   # TypeScript 7.0.2 (앱 + 서비스워커)
npm run lint
npm test            # node + jsdom(컴포넌트) 프로젝트
npm run build
```

## 컨테이너

```bash
docker build -t plantax/she-mobile:dev .
docker run -p 3002:80 -e PLANTAX_API_BASE_URL=http://localhost:8080 plantax/she-mobile:dev
```

`/config.js` 는 시작 시 환경변수(`PLANTAX_API_BASE_URL`, `PLANTAX_WS_URL`, `PLANTAX_AUTH_ENABLED`, `PLANTAX_MOCK`, `PLANTAX_DEV_ROLES`, `PLANTAX_OIDC_*`, `PLANTAX_LINK_*`)로 렌더링되며 `sw.js`·`config.js` 는 캐시하지 않습니다.
