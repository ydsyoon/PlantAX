from collections.abc import AsyncIterator
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from plantax_rag.api import create_app
from plantax_rag.embeddings import HashEmbedder
from plantax_rag.llm import LlmUnavailable
from plantax_rag.service import RagService
from plantax_rag.settings import Settings
from plantax_rag.store import MemoryVectorStore

CORPUS_DIR = Path(__file__).resolve().parent.parent / "corpus"


class ScriptedChatModel:
    provider = "mock"

    def __init__(self, answer: str = "", json_answer: str = "", fail: bool = False, model: str = "mock-llm") -> None:
        self.answer = answer
        self.json_answer = json_answer
        self.fail = fail
        self.model = model
        self.calls: list[list[dict]] = []

    async def complete(self, messages: list[dict], json_mode: bool = False) -> str:
        self.calls.append(messages)
        if self.fail:
            raise LlmUnavailable("scripted failure")
        return self.json_answer if json_mode else self.answer

    async def stream(self, messages: list[dict]) -> AsyncIterator[str]:
        self.calls.append(messages)
        if self.fail:
            raise LlmUnavailable("scripted failure")
        for index in range(0, len(self.answer), 7):
            yield self.answer[index : index + 7]


@pytest.fixture
def test_settings() -> Settings:
    return replace(
        Settings(),
        vector_store="memory",
        embedder="hash",
        llm_provider="none",
        corpus_dir=str(CORPUS_DIR),
    )


@pytest.fixture
def make_service(test_settings):
    def factory(llm=None, ingest: bool = True) -> RagService:
        from plantax_rag.llm import DisabledChatModel

        service = RagService(test_settings, MemoryVectorStore(), HashEmbedder(), llm or DisabledChatModel())
        if ingest:
            service.ingest()
        return service

    return factory


@pytest.fixture
def service(make_service) -> RagService:
    return make_service()


@pytest.fixture
def client(make_service, test_settings):
    service = make_service(ingest=False)
    app = create_app(service_factory=lambda: service, settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
