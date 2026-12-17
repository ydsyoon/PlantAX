# ai-rag — 안전문서 RAG 서비스 (:8204)

울산 가상 CDU-1(C-101 상압증류탑, H-101 가열로, P-101 원유 이송 펌프)의 SOP·위험물 요약·사고사례를 근거로 질문에 답하고, 작업허가(PTW) 위험성평가 초안을 만드는 서비스다. 계약은 [interface-spec §8.4](../../docs/architecture/interface-spec.md)를 따른다.

> **코퍼스는 모두 이 포트폴리오를 위해 새로 쓴 가상 문서다.** 실제 사업장 SOP, MSDS, 법규·표준 문구를 복사하지 않았고, 수치(가스 기준, 태그 번호 등)는 시연 시스템과 맞춘 가상 값이다. 실제 안전 판단에 쓰면 안 된다.

## 구성

```
retrieve ──▶ rerank ──▶ generate ──▶ verify_citations
(Oracle 26ai     (벡터+어휘     (Ollama / GitHub    (인용 문장별 근거 검사,
 VECTOR_DISTANCE)  하이브리드)    Models / 추출형)     불일치 재인용·삭제, grounded)
```

| 요소 | 구현 |
|---|---|
| 오케스트레이션 | LangGraph 1.3.4 `StateGraph` (질의응답·PTW 공용 그래프, `task`로 분기). 스트리밍은 `get_stream_writer()` + `stream_mode=["custom","values"]` |
| 벡터 저장소 | Oracle AI Database 26ai AI Vector Search, `oracledb` 26.2 Thin 모드. `RAG.DOC_CHUNK(id, embedder, doc_id, title, chunk_no, section, category, metadata, text CLOB, embedding VECTOR(*, FLOAT32))` — 없으면 자동 생성. 검색은 `VECTOR_DISTANCE(embedding, :q, COSINE)` 정확 검색(코퍼스가 작아 인덱스 없이 수 ms). `VECTOR_STORE=memory`면 NumPy 인메모리 저장소 |
| 임베딩 | Ollama `nomic-embed-text`(768차원, `search_document:`/`search_query:` 접두어). 실패 시 결정적 해시 n-gram 임베딩(384차원). 행마다 `embedder` 이름을 저장하고 같은 임베더 행끼리만 비교 |
| 재순위 | 0.55×코사인 + 0.45×한글 바이그램 포함률 + 설비 태그·작업유형 메타데이터 가중치, 문서당 최대 2청크 |
| 생성 | `LLM_PROVIDER=ollama`(기본 `qwen3:1.7b`, `think:false`, `<think>` 제거) / `github`(GitHub Models OpenAI 호환 엔드포인트, `GITHUB_TOKEN`) / `none`. 실패하면 근거 문장을 그대로 인용하는 추출형 답변(`model:"extractive"`) |
| 출처 검증 | 문장마다 인용 번호의 청크가 그 문장을 뒷받침하는지(바이그램 포함률 ≥ 0.35, 문장의 수치가 청크에 존재) 검사. 다른 청크가 뒷받침하면 재인용, 아무 청크도 없으면 문장 삭제. LLM 답변이 전부 삭제되면 추출형으로 대체. `grounded` = 남은 답변이 근거로 뒷받침되고 "확인할 수 없음" 답변이 아님 |
| PTW 위험성평가 | 설비·작업유형·설명으로 다중 질의 검색 → LLM JSON 초안 또는 추출형(“위험요인/안전대책/보호구” 섹션 글머리표) → 근거 검사(`unverifiedItems`) → 작업유형별 최소 기준 병합. `gasTestRequired`는 규칙(HOT·CONFINED 항상, 공정 설비 COLD, 현장 ELECTRICAL)으로 결정해 LLM이 끌 수 없다 |

## API

| 메서드 | 경로 | 비고 |
|---|---|---|
| POST | `/api/ai/rag/ask` | `{"question","k":4}` → `{"answer","sources":[{"docId","title","chunkId","text","score","cited"}],"model","grounded","verification"}` |
| POST | `/api/ai/rag/ask/stream` | SSE. `event: token`(문자열, 줄바꿈은 여러 `data:` 줄) → `event: sources`(JSON) → `event: done`(검증 후 최종 답변·model·grounded) |
| POST | `/api/ai/rag/ptw-risk` | `{"equipmentId","workType":"HOT|COLD|CONFINED|ELECTRICAL","description"}` → `{"hazards","controls","requiredPpe","gasTestRequired","gasTestCriteria","sources","model","unverifiedItems","generatedAt","disclaimer"}` |
| POST | `/api/ai/rag/ingest` | 코퍼스 재색인 → `{"documents","chunks","embedder"}` |
| GET | `/api/ai/rag/documents` | 문서 목록(가상 문서 표시 `fictional:true`) |
| GET | `/api/ai/rag/status` | `{"llmProvider","llmModel","embedModel","chunks","vectorStore",...}` |
| GET | `/health`, `/metrics` | `{"status":"UP"}`, Prometheus(`plantax_rag_*`) |

오류는 공통 형식 `{"code","message","details"}`(422 `VALIDATION_ERROR` 등)이다. 저장소가 비어 있으면 기동 시 자동 색인한다.

## 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `VECTOR_STORE` | `oracle` | `oracle` 연결 실패(기본 90초 재시도) 시 인메모리로 폴백하고 `status.vectorStoreWarning`에 표시 |
| `ORACLE_DSN` / `ORACLE_USER` / `ORACLE_PASSWORD` | `oracle:1521/FREEPDB1` / `rag` / `plantax` | |
| `OLLAMA_BASE_URL` | `http://ollama:11434` | |
| `LLM_PROVIDER` / `LLM_MODEL` | `ollama` / `qwen3:1.7b` | `github`, `none` 가능 |
| `GITHUB_TOKEN` / `GITHUB_MODELS_MODEL` | - / `openai/gpt-4.1-mini` | |
| `EMBEDDER` / `EMBED_MODEL` | `auto` / `nomic-embed-text` | `hash`로 고정 가능 |
| `CITATION_SUPPORT_THRESHOLD` | `0.35` | 출처 검증 임계값 |
| `CORPUS_DIR` | `./corpus` | |

## 실행·테스트

```bash
cd ai/rag
py -3.14 -m venv .venv && .venv/Scripts/pip install -e ".[test]"
VECTOR_STORE=memory EMBEDDER=hash LLM_PROVIDER=none .venv/Scripts/python -m plantax_rag
.venv/Scripts/python -m pytest -q

# Oracle 통합 테스트 (Oracle AI Database 26ai Free 컨테이너)
docker run -d --name rag-oracle -p 15210:1521 -e ORACLE_PASSWORD=sys -e APP_USER=rag -e APP_USER_PASSWORD=plantax gvenzl/oracle-free:23.26.4-slim-faststart
ORACLE_TEST_DSN=localhost:15210/FREEPDB1 .venv/Scripts/python -m pytest -q -m oracle

# 이미지 (빌드 컨텍스트 = ai/)
docker build -f ai/rag/Dockerfile -t plantax/ai-rag:dev ai
```

## 검색 평가

`eval/qa.jsonl`(20문항, 기대 문서·키워드·정답 요약)과 `eval/run_eval.py`로 측정한다. 기본은 재현 가능한 조건(인메모리 저장소 + 해시 임베딩 + 추출형 답변)이며, `--use-env`를 주면 환경 변수대로(Oracle·Ollama 등) 평가한다. `--ragas-out`은 RAGAS(`user_input`, `response`, `retrieved_contexts`, `reference`) 형식 JSONL을 쓴다. RAGAS 자체 실행은 평가용 LLM이 필요해 선택 사항으로 남겼다.

```bash
.venv/Scripts/python eval/run_eval.py --out data/eval-report.json --min-hit-rate 0.9
```

2026-12-17 측정값(해시 임베딩·추출형, 인메모리와 Oracle 26ai 결과 동일):

| 지표 | 값 |
|---|---|
| Hit rate@4 | 1.00 |
| Top-1 정확도 | 0.90 |
| MRR | 0.95 |
| 출처 정확도(인용된 출처 중 기대 문서 비율) | 0.74 |
| 키워드 재현율 | 0.95 |
| grounded 비율 | 1.00 |

`nomic-embed-text`와 LLM을 쓰면 수치가 달라지므로, 모델을 바꿀 때 같은 스크립트로 다시 측정해 비교한다. 한계와 사용 원칙은 [MODEL_CARD.md](MODEL_CARD.md)에 정리했다.
