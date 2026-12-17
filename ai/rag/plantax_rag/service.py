import asyncio
import logging
import threading
from collections.abc import AsyncIterator
from dataclasses import dataclass

from . import metrics
from .corpus import chunk_corpus, load_corpus
from .embeddings import Embedder, build_embedder
from .graph import GraphDependencies, RagState, build_graph
from .llm import ChatModel, build_chat_model
from .ptw import WORK_TYPE_LABELS, WORK_TYPE_QUERY_TERMS, build_query
from .settings import Settings
from .store import VectorStore, build_store

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class StreamEvent:
    event: str
    data: object


class RagService:
    def __init__(
        self,
        settings: Settings,
        store: VectorStore,
        embedder: Embedder,
        llm: ChatModel,
        store_warning: str | None = None,
    ) -> None:
        self.settings = settings
        self.store = store
        self.embedder = embedder
        self.llm = llm
        self.store_warning = store_warning
        self._ingest_lock = threading.Lock()
        self.graph = build_graph(GraphDependencies(settings, store, embedder, llm))

    @classmethod
    def from_settings(cls, settings: Settings) -> "RagService":
        store, warning = build_store(settings)
        embedder = build_embedder(settings)
        return cls(settings, store, embedder, build_chat_model(settings), warning)

    def chunk_count(self) -> int:
        count = self.store.count(self.embedder.name)
        metrics.CHUNKS.set(count)
        return count

    def ingest(self) -> dict:
        with self._ingest_lock:
            documents = load_corpus(self.settings.corpus_dir)
            chunks = chunk_corpus(documents)
            vectors = self.embedder.embed_documents([chunk.text for chunk in chunks])
            inserted = self.store.replace_all(self.embedder.name, chunks, vectors)
            metrics.CHUNKS.set(inserted)
            log.info("ingested %d documents / %d chunks with %s", len(documents), inserted, self.embedder.name)
            return {"documents": len(documents), "chunks": inserted, "embedder": self.embedder.name}

    def ensure_ingested(self) -> None:
        if self.chunk_count() == 0:
            self.ingest()

    def documents(self) -> list[dict]:
        return self.store.documents(self.embedder.name)

    def status(self) -> dict:
        return {
            "llmProvider": self.settings.llm_provider,
            "llmModel": self.llm.model,
            "embedModel": self.embedder.name,
            "embedDimensions": self.embedder.dimensions,
            "chunks": self.chunk_count(),
            "vectorStore": self.store.name,
            "vectorStoreWarning": self.store_warning,
            "graph": ["retrieve", "rerank", "generate", "verify_citations"],
        }

    def _qa_state(self, question: str, k: int, stream: bool) -> RagState:
        return {"task": "qa", "stream": stream, "question": question, "query": question, "k": k}

    async def ask(self, question: str, k: int = 4) -> dict:
        final = await self.graph.ainvoke(self._qa_state(question, k, False))
        return final["result"]

    async def ask_stream(self, question: str, k: int = 4) -> AsyncIterator[StreamEvent]:
        final: dict | None = None
        async for mode, payload in self.graph.astream(
            self._qa_state(question, k, True), stream_mode=["custom", "values"]
        ):
            if mode == "custom" and payload.get("type") == "token":
                yield StreamEvent("token", payload["text"])
            elif mode == "values":
                final = payload
        result = (final or {}).get("result") or {}
        yield StreamEvent("sources", result.get("sources", []))
        yield StreamEvent(
            "done",
            {
                "answer": result.get("answer", ""),
                "model": result.get("model", "extractive"),
                "grounded": result.get("grounded", False),
                "verification": result.get("verification", {}),
            },
        )

    async def ptw_risk(self, equipment_id: str, work_type: str, description: str) -> dict:
        state: RagState = {
            "task": "ptw",
            "stream": False,
            "question": description,
            "query": build_query(equipment_id, work_type, description),
            "extra_queries": [
                f"{WORK_TYPE_LABELS[work_type]} {WORK_TYPE_QUERY_TERMS[work_type]} 안전대책",
                f"{equipment_id} {description} 사고사례 재발 방지 대책",
            ],
            "k": 10,
            "work_type": work_type,
            "equipment_id": equipment_id,
            "description": description,
        }
        final = await self.graph.ainvoke(state)
        return final["result"]

    async def startup(self) -> None:
        if self.settings.auto_ingest:
            await asyncio.to_thread(self.ensure_ingested)
