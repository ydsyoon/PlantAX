import os
from dataclasses import replace

import pytest

from plantax_rag.corpus import chunk_corpus, load_corpus
from plantax_rag.embeddings import HashEmbedder

from .conftest import CORPUS_DIR

ORACLE_TEST_DSN = os.environ.get("ORACLE_TEST_DSN")

pytestmark = [
    pytest.mark.oracle,
    pytest.mark.skipif(not ORACLE_TEST_DSN, reason="ORACLE_TEST_DSN not set (needs an Oracle AI Database 26ai container)"),
]


@pytest.fixture
def oracle_store():
    from plantax_rag.store import OracleVectorStore

    store = OracleVectorStore(
        ORACLE_TEST_DSN,
        os.environ.get("ORACLE_TEST_USER", "rag"),
        os.environ.get("ORACLE_TEST_PASSWORD", "plantax"),
        "DOC_CHUNK_TEST",
    )
    yield store
    with store._pool.acquire() as connection:
        with connection.cursor() as cursor:
            cursor.execute("DROP TABLE DOC_CHUNK_TEST PURGE")
    store.close()


def test_oracle_vector_search_roundtrip(oracle_store):
    embedder = HashEmbedder()
    chunks = chunk_corpus(load_corpus(CORPUS_DIR))
    inserted = oracle_store.replace_all(embedder.name, chunks, embedder.embed_documents([c.text for c in chunks]))
    assert inserted == len(chunks)
    assert oracle_store.count(embedder.name) == len(chunks)
    assert oracle_store.count("other-embedder") == 0
    results = oracle_store.search(embedder.name, embedder.embed_query("황화수소 2차 경보 대피"), 5)
    assert len(results) == 5
    assert results[0].score >= results[-1].score
    assert any(result.chunk.doc_id in ("MSDS-H2S-001", "SOP-GAS-001") for result in results)
    assert "황화수소" in "".join(result.chunk.text for result in results)
    documents = oracle_store.documents(embedder.name)
    assert len(documents) == len(load_corpus(CORPUS_DIR))
    oracle_store.replace_all(embedder.name, chunks[:3], embedder.embed_documents([c.text for c in chunks[:3]]))
    assert oracle_store.count(embedder.name) == 3


def test_service_on_oracle_store(oracle_store, make_service, test_settings):
    import asyncio

    from plantax_rag.llm import DisabledChatModel
    from plantax_rag.service import RagService

    service = RagService(replace(test_settings, vector_store="oracle"), oracle_store, HashEmbedder(), DisabledChatModel())
    service.ingest()
    result = asyncio.run(service.ask("H-101 화기작업 후 화재감시 시간은?", 4))
    assert "30분" in result["answer"]
    assert result["grounded"] is True
