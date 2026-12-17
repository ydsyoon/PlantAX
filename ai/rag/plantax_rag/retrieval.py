from .store import ScoredChunk
from .text import containment, equipment_tags

VECTOR_WEIGHT = 0.55
LEXICAL_WEIGHT = 0.45
EQUIPMENT_METADATA_BOOST = 0.08
EQUIPMENT_TEXT_BOOST = 0.04
WORK_TYPE_BOOST = 0.06
MAX_CHUNKS_PER_DOCUMENT = 2


def rerank(
    query: str,
    candidates: list[ScoredChunk],
    k: int,
    work_type: str | None = None,
    max_per_document: int = MAX_CHUNKS_PER_DOCUMENT,
) -> list[ScoredChunk]:
    tags = equipment_tags(query)
    rescored: list[ScoredChunk] = []
    for candidate in candidates:
        lexical = containment(query, candidate.chunk.text)
        boost = 0.0
        chunk_equipment = set(candidate.chunk.metadata.get("equipment", []))
        chunk_text_tags = equipment_tags(candidate.chunk.text)
        if tags & chunk_equipment:
            boost += EQUIPMENT_METADATA_BOOST
        if tags & chunk_text_tags:
            boost += EQUIPMENT_TEXT_BOOST
        if work_type and work_type in candidate.chunk.metadata.get("workTypes", []):
            boost += WORK_TYPE_BOOST
        score = VECTOR_WEIGHT * candidate.vector_score + LEXICAL_WEIGHT * lexical + boost
        rescored.append(candidate.with_scores(score, lexical))
    rescored.sort(key=lambda item: item.score, reverse=True)
    selected: list[ScoredChunk] = []
    per_document: dict[str, int] = {}
    for item in rescored:
        if len(selected) >= k:
            break
        if per_document.get(item.chunk.doc_id, 0) >= max_per_document:
            continue
        selected.append(item)
        per_document[item.chunk.doc_id] = per_document.get(item.chunk.doc_id, 0) + 1
    if len(selected) < k:
        for item in rescored:
            if len(selected) >= k:
                break
            if item not in selected:
                selected.append(item)
    return selected
