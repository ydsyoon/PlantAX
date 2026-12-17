# ADR-0006 3D 디지털트윈을 웹(Three.js / React Three Fiber)으로 구현

- 상태: 승인 (2027-01-27, W4)
- 결정자: 아키텍트(A), 프런트 개발(R), 고객 운전팀(C)
- 관련: DESIGN §2.6·§4.4, UI-10, `web/twin-web`

## 맥락

- 기존 포트폴리오(SmartFactory)는 Unity 3D 데스크톱 클라이언트였다. 정유 현장에서는 제어실 PC·태블릿·노트북 등 단말이 다양하고, 설치형 클라이언트 배포는 보안 심의 대상이다.
- 업계 대표 플랫폼 NVIDIA Omniverse는 개인 개발자 무료지만 고사양 GPU와 별도 런타임이 필요하다.
- 요구 성능: 60 fps, 태그 반영 지연 < 1 s, 알람 시 설비 강조, What-if(가열로 O2) 슬라이더.

## 결정

- `twin-web`: React 19.3 + **React Three Fiber 9.8 / three 0.187 / drei 10.7**, glTF(GLB) 모델은 `scripts/build-glb.mjs`로 생성해 저장소에 포함.
- 실시간 데이터는 historian-svc STOMP `/topic/tags`(1초), `/topic/events`를 구독하고, What-if는 `POST /api/ai/energy/optimize`를 호출한다.
- console-web(UI-10 진입점)과 같은 OIDC 클라이언트(`plantax-web`)와 `/config.js` 런타임 설정을 공유한다.

## 대안

| 대안 | 기각 사유 |
|---|---|
| Unity WebGL | 빌드 크기·로딩 시간, React 콘솔과의 상태 공유 어려움 |
| NVIDIA Omniverse | GPU 요구, 웹 배포·접근성 부족 |
| Ignition Perspective 3D | 트라이얼 2시간 리셋, 3D 표현력 제한 |

## 결과

- 장점: 설치 없이 URL 접속, TypeScript 단일 스택, 콘솔과 컴포넌트·인증 재사용.
- 단점: 대형 CAD(수십만 폴리곤) 직접 사용 불가 → 확산 시 LOD·Draco 압축 파이프라인 필요. 물리 시뮬레이션은 process-sim이 담당하고 트윈은 시각화에 한정.
