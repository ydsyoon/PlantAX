import asyncio
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from . import metrics
from .citations import verify_answer
from .embeddings import Embedder
from .extractive import extractive_answer, tokenize_for_stream
from .llm import ChatModel, LlmUnavailable
from .prompts import NO_CONTEXT_ANSWER, ptw_messages, qa_messages
from .ptw import (
    RiskDraft,
    WORK_TYPE_LABELS,
    equipment_label,
    extract_risk_draft,
    gas_test_criteria,
    gas_test_required,
    merge_baseline,
    parse_llm_draft,
    verify_draft,
)
from .retrieval import rerank
from .settings import Settings
from .store import ScoredChunk, VectorStore

log = logging.getLogger(__name__)


class RagState(TypedDict, total=False):
    task: str
    stream: bool
    question: str
    query: str
    extra_queries: list[str]
    k: int
    work_type: str
    equipment_id: str
    description: str
    candidates: list[ScoredChunk]
    contexts: list[ScoredChunk]
    answer: str
    draft: RiskDraft
    model: str
    llm_error: str
    no_context: bool
    result: dict[str, Any]


@dataclass
class GraphDependencies:
    settings: Settings
    store: VectorStore
    embedder: Embedder
    llm: ChatModel


def source_payload(contexts: list[ScoredChunk], cited: set[int], include_text: bool = True) -> list[dict]:
    payload = []
    for index, scored in enumerate(contexts, start=1):
        entry = {
            "docId": scored.chunk.doc_id,
            "title": scored.chunk.title,
            "chunkId": scored.chunk.chunk_id,
            "score": round(scored.score, 4),
            "cited": index in cited,
        }
        if include_text:
            entry["text"] = scored.chunk.text
        payload.append(entry)
    return payload


def build_graph(dependencies: GraphDependencies):
    settings = dependencies.settings

    async def retrieve(state: RagState) -> dict:
        limit = max(state["k"] * settings.candidate_multiplier, 12)
        merged: dict[str, ScoredChunk] = {}
        for query in [state["query"], *state.get("extra_queries", [])]:
            vector = await asyncio.to_thread(dependencies.embedder.embed_query, query)
            found = await asyncio.to_thread(dependencies.store.search, dependencies.embedder.name, vector, limit)
            for candidate in found:
                current = merged.get(candidate.chunk.chunk_id)
                if current is None or candidate.vector_score > current.vector_score:
                    merged[candidate.chunk.chunk_id] = candidate
        candidates = sorted(merged.values(), key=lambda item: item.vector_score, reverse=True)
        return {"candidates": candidates}

    async def rerank_node(state: RagState) -> dict:
        contexts = rerank(state["query"], state.get("candidates", []), state["k"], state.get("work_type"))
        no_context = not contexts or contexts[0].score < settings.min_relevance
        return {"contexts": contexts, "no_context": no_context}

    async def generate_answer(state: RagState) -> dict:
        writer = get_stream_writer()
        contexts = state["contexts"]
        if state.get("no_context"):
            if state.get("stream"):
                for piece in tokenize_for_stream(NO_CONTEXT_ANSWER):
                    writer({"type": "token", "text": piece})
            return {"answer": NO_CONTEXT_ANSWER, "model": "extractive"}
        messages = qa_messages(state["question"], contexts)
        emitted = False
        try:
            if dependencies.llm.provider == "none":
                raise LlmUnavailable("LLM_PROVIDER=none")
            if state.get("stream"):
                pieces: list[str] = []
                async for piece in dependencies.llm.stream(messages):
                    pieces.append(piece)
                    emitted = True
                    writer({"type": "token", "text": piece})
                answer = "".join(pieces).strip()
                if not answer:
                    raise RuntimeError("empty streamed answer")
            else:
                answer = await dependencies.llm.complete(messages)
            return {"answer": answer, "model": dependencies.llm.model}
        except Exception as error:
            if dependencies.llm.provider != "none":
                log.warning("llm generation failed, using extractive answer: %s", error)
                metrics.LLM_FALLBACKS.labels(reason=type(error).__name__).inc()
            answer = extractive_answer(state["question"], contexts) or NO_CONTEXT_ANSWER
            if state.get("stream"):
                if emitted:
                    writer({"type": "token", "text": "\n\n"})
                for piece in tokenize_for_stream(answer):
                    writer({"type": "token", "text": piece})
            return {"answer": answer, "model": "extractive", "llm_error": str(error)}

    async def generate_risk(state: RagState) -> dict:
        contexts = state["contexts"]
        work_type = state["work_type"]
        messages = ptw_messages(
            equipment_label(state["equipment_id"]), WORK_TYPE_LABELS[work_type], state.get("description", ""), contexts
        )
        try:
            if dependencies.llm.provider == "none":
                raise LlmUnavailable("LLM_PROVIDER=none")
            content = await dependencies.llm.complete(messages, json_mode=True)
            return {"draft": parse_llm_draft(content), "model": dependencies.llm.model}
        except Exception as error:
            if dependencies.llm.provider != "none":
                log.warning("llm risk draft failed, using extractive draft: %s", error)
                metrics.LLM_FALLBACKS.labels(reason=type(error).__name__).inc()
            draft = extract_risk_draft(state["query"], contexts, work_type)
            return {"draft": draft, "model": "extractive", "llm_error": str(error)}

    async def generate(state: RagState) -> dict:
        if state["task"] == "ptw":
            return await generate_risk(state)
        return await generate_answer(state)

    def verify_qa(state: RagState) -> dict:
        contexts = state["contexts"]
        threshold = settings.citation_support_threshold
        model = state["model"]
        verification = verify_answer(state["answer"], contexts, threshold)
        fallback_reason = None
        if not state.get("no_context") and model != "extractive" and verification.supported == 0:
            fallback_reason = "LLM 답변의 모든 주장이 출처 검증을 통과하지 못해 추출형 답변으로 대체"
            original = verification.summary()
            answer = extractive_answer(state["question"], contexts) or NO_CONTEXT_ANSWER
            verification = verify_answer(answer, contexts, threshold)
            model = "extractive"
            summary = verification.summary()
            summary["replacedLlmAnswer"] = original
        else:
            summary = verification.summary()
        if fallback_reason:
            summary["fallbackReason"] = fallback_reason
        if state.get("llm_error"):
            summary["llmError"] = state["llm_error"]
        grounded = verification.grounded and not state.get("no_context")
        metrics.GROUNDED.labels(grounded=str(grounded).lower()).inc()
        result = {
            "answer": verification.answer or NO_CONTEXT_ANSWER,
            "sources": source_payload(contexts, verification.cited_indices),
            "model": model,
            "grounded": grounded,
            "verification": summary,
        }
        return {"result": result, "model": model}

    def verify_ptw(state: RagState) -> dict:
        contexts = state["contexts"]
        work_type = state["work_type"]
        draft = state["draft"]
        unverified, cited = verify_draft(draft, contexts, settings.citation_support_threshold)
        merge_baseline(draft, work_type)
        result = {
            "hazards": draft.hazards,
            "controls": draft.controls,
            "requiredPpe": draft.required_ppe,
            "gasTestRequired": gas_test_required(state["equipment_id"], work_type, state.get("description", "")),
            "gasTestCriteria": gas_test_criteria(work_type),
            "sources": source_payload(contexts, cited, include_text=False),
            "model": state["model"],
            "unverifiedItems": unverified,
            "generatedAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "disclaimer": "AI 초안입니다. 안전관리자가 현장 확인 후 확정해야 하며 최종 판단은 사람이 합니다.",
        }
        if state.get("llm_error"):
            result["llmError"] = state["llm_error"]
        return {"result": result}

    def verify_citations(state: RagState) -> dict:
        if state["task"] == "ptw":
            return verify_ptw(state)
        return verify_qa(state)

    graph = StateGraph(RagState)
    graph.add_node("retrieve", retrieve)
    graph.add_node("rerank", rerank_node)
    graph.add_node("generate", generate)
    graph.add_node("verify_citations", verify_citations)
    graph.add_edge(START, "retrieve")
    graph.add_edge("retrieve", "rerank")
    graph.add_edge("rerank", "generate")
    graph.add_edge("generate", "verify_citations")
    graph.add_edge("verify_citations", END)
    return graph.compile()
