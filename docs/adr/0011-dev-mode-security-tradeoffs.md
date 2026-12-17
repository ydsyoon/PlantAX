# ADR-0011 개발·시연 모드 보안 절충과 운영 전환 시 변경 사항

- 상태: 승인 (2027-01-29, W4) — 운영 전환 시 재검토 필수
- 결정자: 아키텍트(A), 고객 OT보안·IT보안 담당(C), PM(I)
- 관련: [interface-spec §4·§9](../architecture/interface-spec.md), `infra/compose/compose.yaml`, `infra/helm/plantax`, 리스크 R-03·R-15, ops/01-transition-checklist.md

## 맥락

- 포트폴리오 시연 환경은 1대 PC에서 `docker compose`로 원클릭 기동되어야 하고, 평가자가 계정·인증서 설정 없이 시나리오를 재현할 수 있어야 한다.
- 반면 실제 정유공장 운영 환경은 IEC 62443(영역·conduit), 고객 보안 심의, 개인정보·감사 요구를 충족해야 한다.
- 두 요구를 동시에 만족할 수 없으므로 **의도적 절충을 명시적으로 기록**하고 운영 전환 체크리스트로 연결한다.

## 결정 (개발·시연 모드에서 허용하는 것)

| # | 항목 | 개발·시연 모드 | 운영 전환 시 |
|---|---|---|---|
| 1 | OPC UA 보안 | SecurityPolicy None 허용, 익명 로그인, 클라이언트 인증서 자동 신뢰 | `Basic256Sha256` + SignAndEncrypt만 허용, 익명 금지, 인증서는 OT보안 담당이 수동 신뢰 등록, 만료 관리 |
| 2 | Keycloak | `start-dev`(HTTP, H2 내장 DB), 렐름 import, 부트스트랩 admin/admin | `start` + TLS, 외부 DB(PostgreSQL/Oracle), admin 계정 폐기·고객 SSO(AD) 연동 |
| 3 | 데모 계정 | op1/mt1/sm1/pa1/admin1, 비밀번호 = 사용자명 | 전부 삭제, 고객 인사DB 기반 계정·MFA |
| 4 | `plantax-cli` 클라이언트 | Direct Access Grants(비밀번호 그랜트) 허용 — k6·시연 스크립트용 | 비활성화. 자동화는 client credentials + 최소 권한 서비스 계정 |
| 5 | 인증 우회 | `PLANTAX_AUTH=none`, `authEnabled:false` 가능 | 설정 자체를 운영 이미지에서 차단(프로파일 검사) |
| 6 | 서비스 간 신뢰 | 게이트웨이 단독 인가, 하위 서비스는 `X-User-*` 헤더 신뢰 | mTLS 또는 서비스 메시 + NetworkPolicy로 게이트웨이 외 접근 차단 |
| 7 | 전송 구간 | MQTT 1883, Kafka PLAINTEXT, DB 평문 | MQTT TLS 8883 + 클라이언트 인증서, Kafka SASL_SSL, DB TLS |
| 8 | 비밀값 | compose 환경변수 평문(`plantax`, `PlantaxSys1`) | Kubernetes Secret + 외부 비밀저장소(Vault 등), 주기 교체(Runbook §4.7) |
| 9 | IT → OT 쓰기 | 게이트웨이 `/api/sim/**`, MOC 승인 시 process-sim 설정값 적용 | **운영에서는 IT → L2 이하 쓰기 금지**. 권고값은 HMI(Ignition)에 표시만 하고 운전원이 DCS에서 직접 반영 |
| 10 | Grafana | 익명 Viewer 허용 | 익명 금지, Keycloak OIDC 연동 |

## 대안

- 시연 환경도 운영 수준 보안 적용: 평가자 재현성 저하, 인증서·TLS 설정 오류로 시연 실패 위험 → 기각.
- 보안 설정을 문서화하지 않음: 포트폴리오 검토자가 "보안 무지"로 오인, 운영 이관 시 누락 위험 → 기각.

## 결과

- 장점: 원클릭 재현성 확보, 절충 내역이 운영 전환 체크리스트(ops/01 §5)와 1:1 연결됨.
- 단점: 개발 모드 설정이 그대로 운영에 넘어갈 위험 → CI에서 운영 values(`values-prod.yaml`)에 `start-dev`, `PLANTAX_AUTH=none`, 데모 사용자 포함 시 실패시키는 정책 검사를 추가(운영 전환 과제).
- 특히 #9(IT → OT 쓰기)는 Purdue 모델의 단방향 원칙(DESIGN §7)과 상충하므로 시연 기능임을 UI에 표시한다.
