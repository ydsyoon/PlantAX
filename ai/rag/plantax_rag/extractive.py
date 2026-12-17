from dataclasses import dataclass

from .prompts import FINAL_DECISION_NOTE
from .store import ScoredChunk
from .text import BULLET_PREFIX_PATTERN, containment, jaccard, split_sentences, substantive_length

EXTRACTIVE_INTRO = "검색된 문서 근거 요약:"
MIN_SENTENCE_LENGTH = 10


@dataclass(frozen=True)
class Evidence:
    text: str
    source_index: int
    section: str
    score: float


def evidence_sentences(contexts: list[ScoredChunk]) -> list[Evidence]:
    evidence: list[Evidence] = []
    for index, scored in enumerate(contexts, start=1):
        lines = scored.chunk.text.splitlines()
        body = lines[1:] if lines and lines[0].startswith("[") else lines
        for line in body:
            content = BULLET_PREFIX_PATTERN.sub("", line).strip()
            for sentence in split_sentences(content):
                if substantive_length(sentence) >= MIN_SENTENCE_LENGTH:
                    evidence.append(Evidence(sentence.strip(), index, scored.chunk.section, scored.score))
    return evidence


def _select(candidates: list[tuple[float, Evidence]], limit: int) -> list[Evidence]:
    chosen: list[Evidence] = []
    for _, item in sorted(candidates, key=lambda pair: pair[0], reverse=True):
        if len(chosen) >= limit:
            break
        if any(jaccard(item.text, existing.text) > 0.7 for existing in chosen):
            continue
        chosen.append(item)
    return chosen


def _format(sentence: str, index: int) -> str:
    body = sentence.rstrip()
    if body.endswith("."):
        return f"- {body[:-1].rstrip()} [{index}]."
    return f"- {body} [{index}]"


def extractive_answer(question: str, contexts: list[ScoredChunk], max_sentences: int = 4) -> str:
    candidates = [
        (0.6 * containment(question, item.text) + 0.2 * containment(item.section, question) + 0.2 * item.score, item)
        for item in evidence_sentences(contexts)
    ]
    chosen = _select(candidates, max_sentences)
    if not chosen:
        return ""
    lines = [EXTRACTIVE_INTRO]
    lines.extend(_format(item.text, item.source_index) for item in chosen)
    lines.append(FINAL_DECISION_NOTE)
    return "\n".join(lines)


def tokenize_for_stream(text: str) -> list[str]:
    pieces: list[str] = []
    current = ""
    for character in text:
        current += character
        if character in (" ", "\n"):
            pieces.append(current)
            current = ""
    if current:
        pieces.append(current)
    return pieces
