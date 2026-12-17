import re
from dataclasses import dataclass, field

from .store import ScoredChunk
from .text import (
    BULLET_PREFIX_PATTERN,
    CITATION_PATTERN,
    citation_indices,
    containment,
    numbers_outside_tags,
    split_sentences,
    strip_citations,
    substantive_length,
)

MIN_CLAIM_LENGTH = 8
UNKNOWN_MARKERS = ("확인할 수 없", "찾을 수 없", "문서에 없")


@dataclass(frozen=True)
class SupportResult:
    score: float
    missing_numbers: tuple[str, ...]

    def supports(self, threshold: float) -> bool:
        return self.score >= threshold and not self.missing_numbers


@dataclass
class ClaimCheck:
    claim: str
    cited: list[int]
    status: str
    supported_by: list[int] = field(default_factory=list)
    score: float = 0.0
    reason: str = ""

    def as_dict(self) -> dict:
        return {
            "claim": self.claim,
            "cited": self.cited,
            "status": self.status,
            "supportedBy": self.supported_by,
            "score": round(self.score, 3),
            "reason": self.reason,
        }


@dataclass
class Verification:
    answer: str
    claims: list[ClaimCheck]

    @property
    def supported(self) -> int:
        return sum(1 for claim in self.claims if claim.status in ("SUPPORTED", "RECITED"))

    @property
    def dropped(self) -> int:
        return sum(1 for claim in self.claims if claim.status == "DROPPED")

    @property
    def recited(self) -> int:
        return sum(1 for claim in self.claims if claim.status == "RECITED")

    @property
    def unknown(self) -> bool:
        return any(claim.status == "UNKNOWN" for claim in self.claims)

    @property
    def grounded(self) -> bool:
        return self.supported > 0 and not self.unknown

    @property
    def cited_indices(self) -> set[int]:
        indices: set[int] = set()
        for claim in self.claims:
            indices.update(claim.supported_by)
        return indices

    def summary(self) -> dict:
        return {
            "checkedClaims": sum(1 for claim in self.claims if claim.status != "NEUTRAL"),
            "supportedClaims": self.supported,
            "recitedClaims": self.recited,
            "droppedClaims": self.dropped,
            "dropped": [claim.as_dict() for claim in self.claims if claim.status == "DROPPED"],
        }


def support(claim: str, evidence: str) -> SupportResult:
    missing = tuple(sorted(numbers_outside_tags(claim) - numbers_outside_tags(evidence)))
    return SupportResult(containment(claim, evidence), missing)


def _is_neutral(claim: str) -> bool:
    stripped = claim.strip()
    return (
        substantive_length(stripped) < MIN_CLAIM_LENGTH
        or stripped.endswith(":")
        or stripped.startswith("※")
        or stripped.startswith("#")
    )


def _merge_citation_fragments(sentences: list[str]) -> list[str]:
    merged: list[str] = []
    for sentence in sentences:
        if merged and not strip_citations(sentence).strip(" .") and CITATION_PATTERN.search(sentence):
            merged[-1] = f"{merged[-1]} {sentence.strip()}"
        else:
            merged.append(sentence)
    return merged


def _render(claim: str, indices: list[int]) -> str:
    markers = "".join(f"[{index}]" for index in indices)
    body = claim.rstrip()
    if body.endswith("."):
        return f"{body[:-1].rstrip()} {markers}."
    return f"{body} {markers}"


def check_claim(sentence: str, contexts: list[ScoredChunk], threshold: float) -> tuple[ClaimCheck, str | None]:
    claim = strip_citations(sentence)
    cited = [index for index in citation_indices(sentence)]
    valid_cited = [index for index in cited if 1 <= index <= len(contexts)]
    if _is_neutral(claim):
        return ClaimCheck(claim, cited, "NEUTRAL"), claim
    if any(marker in claim for marker in UNKNOWN_MARKERS):
        return ClaimCheck(claim, cited, "UNKNOWN", reason="모델이 근거 부족을 명시"), claim
    results = {index: support(claim, contexts[index - 1].chunk.text) for index in range(1, len(contexts) + 1)}
    supported_cited = [index for index in valid_cited if results[index].supports(threshold)]
    if supported_cited:
        best = max(results[index].score for index in supported_cited)
        return ClaimCheck(claim, cited, "SUPPORTED", supported_cited, best), _render(claim, supported_cited)
    supporting = sorted(
        (index for index, result in results.items() if result.supports(threshold)),
        key=lambda index: results[index].score,
        reverse=True,
    )
    if supporting:
        best_index = supporting[0]
        reason = "인용 번호가 근거와 맞지 않아 재인용" if cited else "인용 누락, 근거 문서로 재인용"
        return (
            ClaimCheck(claim, cited, "RECITED", [best_index], results[best_index].score, reason),
            _render(claim, [best_index]),
        )
    best_score = max((result.score for result in results.values()), default=0.0)
    missing = sorted({number for index in valid_cited for number in results[index].missing_numbers})
    if missing:
        reason = f"인용 문서에 없는 수치: {', '.join(missing)}"
    elif not cited:
        reason = "인용이 없고 뒷받침하는 문서가 없음"
    else:
        reason = "인용 문서가 주장을 뒷받침하지 않음"
    return ClaimCheck(claim, cited, "DROPPED", [], best_score, reason), None


def verify_answer(answer: str, contexts: list[ScoredChunk], threshold: float) -> Verification:
    checks: list[ClaimCheck] = []
    output_lines: list[str] = []
    for line in answer.splitlines():
        if not line.strip():
            if output_lines and output_lines[-1] != "":
                output_lines.append("")
            continue
        prefix_match = BULLET_PREFIX_PATTERN.match(line)
        prefix = prefix_match.group(0) if prefix_match else ""
        content = line[len(prefix) :]
        if content.lstrip().startswith(("#", "※")):
            checks.append(ClaimCheck(content.strip(), [], "NEUTRAL"))
            output_lines.append(line)
            continue
        kept: list[str] = []
        for sentence in _merge_citation_fragments(split_sentences(content)):
            check, rendered = check_claim(sentence, contexts, threshold)
            checks.append(check)
            if rendered is not None:
                kept.append(rendered)
        if kept:
            output_lines.append(prefix + " ".join(kept))
    while output_lines and output_lines[-1] == "":
        output_lines.pop()
    rebuilt = re.sub(r"\n{3,}", "\n\n", "\n".join(output_lines)).strip()
    return Verification(rebuilt, checks)
