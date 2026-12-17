# ADR-0004 로컬 LLM(Ollama) 기본 채택, 외부 프로바이더는 선택, 추출형 폴백 필수

- 상태: 승인 (2027-01-26, W4)
- 결정자: 아키텍트(A), AI 엔지니어(R), 고객 IT팀·안전팀(C)
- 관련: [interface-spec §8.4](../architecture/interface-spec.md), DESIGN §2.2·§2.6, 리스크 R-02

## 맥락

- 고객 보안 정책 가정: SOP·사고사례·위험성평가 등 안전문서는 외부 API로 반출할 수 없다.
- 상용 LLM API(OpenAI·Anthropic)는 유료이며 무료 개발 조건이 없다. GitHub Models는 개발용 무료 할당을 제공한다.
- 안전 판단에 쓰이는 답변이므로 환각을 줄이고 출처를 반드시 제시해야 하며, LLM이 없어도 PTW 업무는 멈추면 안 된다.

## 결정

- 기본 프로바이더: **Ollama 0.40** + `qwen3:1.7b`(생성), `nomic-embed-text`(임베딩, 768차원). `LLM_PROVIDER=ollama`.
- 선택 프로바이더: `LLM_PROVIDER=github`(GitHub Models `openai/gpt-4.1-mini`) — 개발·비교 평가 용도만, 고객 데이터 사용 금지.
- LangGraph 그래프 `retrieve → rerank → generate → verify_citations`. 출처 검증 실패 시 `grounded:false`.
- **폴백 체인**: LLM 실패 → 추출형(extractive) 답변 `model:"extractive"`; 임베딩 실패 → 결정적 해시 임베딩(384차원); ai-rag 자체 실패 → she-svc가 작업유형별 기본 템플릿 `model:"template"` 사용.
- 위험성평가 초안은 항상 **안전관리자 확정(`/risk-assessment/confirm`)** 을 거친다(사람이 최종 책임).

## 대안

| 대안 | 기각 사유 |
|---|---|
| 상용 API 단독 | 보안 정책 위배, 비용 |
| GitHub Models 단독 | 외부 반출, 할당량 소진 시 서비스 중단 |
| 대형 로컬 모델(gpt-oss 20B 등) | 시연 PC 메모리(ai 프로필 +4 GB) 초과. 운영 GPU 서버 확보 시 `LLM_MODEL`만 교체 |

## 결과

- 장점: 데이터 외부 반출 0, 무료, LLM 장애 시에도 출처 기반 답변 유지.
- 단점: 1.7B 모델은 한국어 장문 생성 품질이 제한적 → 평가셋(`ai/rag/eval/qa.jsonl` 20문항)의 hit rate·출처 정확도로 관리하고, 운영 확산 시 모델 상향을 CR로 처리.
- 운영: Runbook "LLM 미가용" 플레이북 참조(ops/03-runbook.md §4.6).
