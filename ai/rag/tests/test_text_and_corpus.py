import math

from plantax_rag.corpus import chunk_corpus, load_corpus
from plantax_rag.embeddings import HashEmbedder
from plantax_rag.text import citation_indices, containment, numbers_outside_tags, strip_citations

from .conftest import CORPUS_DIR


def cosine(left, right):
    return sum(a * b for a, b in zip(left, right))


def test_corpus_has_original_fictional_documents_of_each_kind():
    documents = load_corpus(CORPUS_DIR)
    assert len(documents) >= 12
    categories = {document.category for document in documents}
    assert {"SOP", "MSDS", "INCIDENT"} <= categories
    for document in documents:
        raw = open(document.source_path, encoding="utf-8").read()
        assert "가상" in raw
        assert document.doc_id and document.title


def test_chunks_have_stable_ids_and_drop_disclaimer_lines():
    chunks = chunk_corpus(load_corpus(CORPUS_DIR))
    ids = [chunk.chunk_id for chunk in chunks]
    assert len(ids) == len(set(ids))
    assert all(chunk.chunk_id == f"{chunk.doc_id}#{chunk.chunk_no}" for chunk in chunks)
    assert all("PlantAX 포트폴리오" not in chunk.text for chunk in chunks)
    assert all(len(chunk.text) < 1200 for chunk in chunks)
    assert any(chunk.section == "주요 위험요인" for chunk in chunks)


def test_hash_embedder_is_deterministic_normalized_and_semantic():
    embedder = HashEmbedder()
    first = embedder.embed_query("황화수소 경보 기준")
    second = HashEmbedder().embed_query("황화수소 경보 기준")
    assert first == second
    assert len(first) == 384
    assert math.isclose(sum(value * value for value in first), 1.0, rel_tol=1e-6)
    related = embedder.embed_query("황화수소(H2S) 2차 경보 15 ppm")
    unrelated = embedder.embed_query("전기 차단기 검전기 무전압")
    assert cosine(first, related) > cosine(first, unrelated)


def test_text_helpers():
    assert citation_indices("가스측정을 한다 [1][3, 2].") == [1, 3, 2]
    assert strip_citations("기준은 10 ppm 미만이다 [2].") == "기준은 10 ppm 미만이다 ."
    assert numbers_outside_tags("P-101 흡입 밸브 P-101-MV-01은 19.50 % 이상") == {"19.5"}
    assert containment("황화수소 노출", "씰 챔버에서 황화수소가 방출되어 노출될 수 있다") == 1.0
