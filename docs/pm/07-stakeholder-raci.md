# 07. 이해관계자 관리 및 RACI

> 가상 고객 "울산 ○○에너지 정유공장" 조직을 역할 단위로 가정했다(실명·실조직 아님).

## 1. 이해관계자 목록

| 코드 | 이해관계자 | 소속 | 관심사 / 성공 기준 | 우려 | 관여 전략 |
|---|---|---|---|---|---|
| CPM | 고객 PM (생산기획팀 DT 담당) | 고객 | ROI·일정, 확산 가능성 | 무료 라이선스 PoC가 운영으로 이어질 수 있는가 | 주간보고·게이트 승인, 운영 라이선스 비용 사전 공개 |
| OPR | 운전팀 (CDU 운전 반장) | 고객 | 화면 가독성, 알람 신뢰도, 품질 조기 인지 | AI 권고 오류 책임, 알람 피로 | 화면설계 리뷰, SHAP 근거 표시, UAT 참여 |
| MNT | 정비팀 (회전기기 파트장) | 고객 | 고장 리드타임, WO 자동화 | 오경보로 불필요 출동 | WO는 DRAFT만 생성·승인권 유지, 오경보 피드백 루프 |
| SAF | 안전팀 (안전관리자·허가권자) | 고객 | 가스측정 누락 0건, 법규·사내규정 준수 | AI 초안 의존, 모바일 결재의 책임소재 | BPMN 공동 설계, 확정·승인 권한 유지, CR-001 반영 |
| IT | IT팀 (인프라·DB) | 고객 | 운영 이관성, 표준 DBMS, 백업 | 신규 오픈소스 운영 부담 | Runbook·이관 체크리스트, Oracle 표준 준수(ADR-0007) |
| OTS | OT보안 담당 | 고객 | IEC 62443 영역·conduit, 인증서 | IT → OT 쓰기 경로, 외부 반출 | G2 conduit 사전 심의, ADR-0011 공개 |
| PM | 수행사 PM | 수행사 | 범위·일정·비용·품질·고객 만족 | 보안 심의 지연(ISS-004) | 주간보고, 리스크·CR 관리 |
| PL | 수행사 PL | 수행사 | 통합 품질, 계약 준수 | 다언어 병렬 개발 통합 리스크 | interface-spec 소유(ADR-0010) |
| AR | 수행사 아키텍트 | 수행사 | 아키텍처 일관성, 버전 호환 | 라이선스 한도 | ADR·versions.md 관리 |
| AI | 수행사 AI 엔지니어 | 수행사 | 모델 KPI, MLOps | 데이터 품질·드리프트 | 모델 카드·평가서 공개 |

## 2. 이해관계자 맵 (영향력 × 관심도)

```mermaid
quadrantChart
  title Stakeholder Map (Influence vs Interest)
  x-axis Low Interest --> High Interest
  y-axis Low Influence --> High Influence
  quadrant-1 Manage Closely
  quadrant-2 Keep Satisfied
  quadrant-3 Monitor
  quadrant-4 Keep Informed
  Customer PM: [0.85, 0.90]
  Safety Team: [0.90, 0.80]
  OT Security: [0.45, 0.85]
  IT Team: [0.55, 0.60]
  Operations Team: [0.75, 0.55]
  Maintenance Team: [0.80, 0.45]
```

- **Manage Closely**: 고객 PM, 안전팀, 운전팀, IT팀 — 게이트·UAT 직접 참여.
- **Keep Satisfied**: OT보안 — 관심도는 낮지만 승인권(conduit·인증서)이 크리티컬 패스에 영향 → 설계 승인(G2) 전 사전 심의.
- **Keep Informed**: 정비팀 — WO 자동화 수혜자, 스프린트 리뷰 초대.

## 3. RACI 매트릭스

R = 수행(Responsible), A = 최종 책임·승인(Accountable, 행마다 1명), C = 협의(Consulted), I = 통보(Informed)

| 산출물 / 활동 | 고객 PM | 운전팀 | 정비팀 | 안전팀 | IT | OT보안 | 수행사 PM | PL | 아키텍트 | AI 엔지니어 |
|---|---|---|---|---|---|---|---|---|---|---|
| 과제 캔버스·ROI·제안서 (G0) | **A** | C | C | C | I | I | R | C | C | C |
| AS-IS/TO-BE BPMN (PTW·WO) | I | C | C | **A** | I | I | C | R | C | I |
| 요구사항 정의서 베이스라인 (G1) | **A** | C | C | C | C | C | R | R | C | C |
| 아키텍처·ADR (G2) | I | I | I | I | C | C | I | C | **A**/R | C |
| interface-spec 변경 관리 | I | I | I | I | I | I | I | **A** | R | C |
| OT 연결·conduit·인증서 승인 | I | I | I | I | C | **A** | R | I | R | I |
| 데이터 파이프라인 구축 (M1) | I | I | I | I | C | C | I | **A** | R | I |
| PTW·가스 게이트 구축 (M2) | I | I | C | C | I | I | I | **A** | C | C |
| AI 모델 개발·평가서 (M4) | I | C | C | C | I | I | I | C | C | **A**/R |
| UAT 수행·서명 (G4) | **A** | R | R | R | C | I | R | R | C | C |
| 변경요청(CR) 승인 | **A** | C | C | C | C | C | R | C | C | C |
| 운영 이관·Runbook·SLO (G5/M6) | **A** | I | I | I | R | C | R | R | R | C |
| 장애대응 훈련 | I | I | I | I | C | I | C | **A** | R | C |
| 모델 운영 승격(Staging→Production) | C | C | C | I | **A** | I | I | I | C | R |
| 주간보고·리스크·이슈 관리 | I | I | I | I | I | I | **A**/R | C | C | C |

### 3.1 RACI 운영 규칙

1. 각 행의 A는 정확히 1명. A가 부재하면 위임자를 주간보고에 명시한다.
2. 안전 관련 판단(위험성평가 확정, 허가 승인, MOC 승인)은 시스템 권한(`SAFETY_MANAGER`, `PERMIT_AUTHORITY`)과 RACI의 A가 일치해야 한다 — 고객 안전팀.
3. 운영 이관 후 모델 승격 A는 고객 IT(운영 조직)로 이전하며, 수행사 AI 엔지니어는 하자보수 기간 동안 R로 남는다.

## 4. 커뮤니케이션 계획

| 회의/보고 | 주기 | 참석 | 산출물 | 채널 |
|---|---|---|---|---|
| 주간보고 | 매주 금 16:00 | 고객 PM, 수행사 PM·PL | [주간보고](08-weekly-report-W06.md) | Confluence + 대면 |
| 스프린트 리뷰 | 격주 금(02-12, 02-26, 03-05) | 현업 3팀, 수행팀 | 시연 영상·피드백 | Jira, 대면 |
| 일일 스탠드업 | 매일 09:30 15분 | 수행팀 | Jira 보드 | Teams |
| 게이트 리뷰 | G0~G6 | 고객 PM + 해당 A | 게이트 체크리스트 서명 | 대면 |
| 보안 심의 | 필요 시(G2 전, 파일럿 전) | OT보안, 아키텍트 | conduit 목록, ADR-0011 | 공문 |
