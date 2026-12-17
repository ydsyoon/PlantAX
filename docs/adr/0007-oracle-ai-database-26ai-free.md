# ADR-0007 트랜잭션·벡터 DB로 Oracle AI Database 26ai Free 채택

- 상태: 승인 (2027-01-25, W4)
- 결정자: 아키텍트(A), 고객 IT팀(C — 표준 DBMS 정책), AI 엔지니어(C)
- 관련: DESIGN §2.2·§5.2, [interface-spec §7.2~§7.5, §8.4](../architecture/interface-spec.md), 리스크 R-05

## 맥락

- 가상 고객의 기간계 표준 DBMS는 Oracle이다. 운영 이관 시 DBA 조직·백업 체계를 그대로 활용할 수 있어야 한다.
- RAG는 벡터 검색이 필요하다. 별도 벡터 DB를 두면 운영 대상 제품이 하나 더 늘어난다.
- Oracle AI Database 26ai Free는 무료이나 **2 CPU / 2 GB RAM / 12 GB 사용자 데이터** 제한이 있다.

## 결정

- 단일 PDB `FREEPDB1`에 서비스별 스키마 분리: `PRODUCTION`, `ASSET`, `SHE`, `BATCH`, `RAG`(`infra/compose/oracle/01-users.sql`).
- Java 서비스는 ojdbc17 23.26 + JPA + Flyway, 감사 이력은 Hibernate Envers.
- RAG는 `RAG.DOC_CHUNK.embedding VECTOR(*, FLOAT32)` + `VECTOR_DISTANCE(..., COSINE)` 사용, Python `oracledb` Thin 모드.
- 시계열 데이터는 Oracle에 넣지 않는다(ADR-0002) → 12 GB 한도 보호.

## 대안

| 대안 | 기각 사유 |
|---|---|
| PostgreSQL + pgvector | 기술적으로 충분하나 고객 표준 DBMS·DBA 운영 체계와 불일치 |
| 별도 벡터 DB(Qdrant 등) | 운영 대상 증가, 트랜잭션 데이터와 조인 불가 |
| Oracle XE 21c | 벡터 검색 미지원, 구버전 |

## 결과

- 장점: 운영 이관 시 고객 표준과 일치, 트랜잭션·벡터를 한 DB에서 관리, 무료.
- 단점: 2 GB RAM 제한으로 5개 스키마 동시 부하 시 응답 지연 가능 → 커넥션 풀 서비스당 최대 5, 성능 테스트(k6)에서 확인. 12 GB 한도는 `retentionJob`·감사 로그 보존기간으로 관리.
- 운영 확산 시 Oracle Enterprise/Standard 라이선스 또는 고객 보유 라이선스 활용(투자비 가정).
