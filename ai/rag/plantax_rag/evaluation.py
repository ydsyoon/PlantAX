import json
from dataclasses import dataclass
from pathlib import Path

from .service import RagService
from .text import normalize


@dataclass(frozen=True)
class QaItem:
    item_id: str
    question: str
    expected_doc_ids: tuple[str, ...]
    expected_keywords: tuple[str, ...]
    ground_truth: str


def load_qa(path: str | Path) -> list[QaItem]:
    items = []
    for line in Path(path).read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        row = json.loads(line)
        items.append(
            QaItem(
                item_id=row["id"],
                question=row["question"],
                expected_doc_ids=tuple(row["expectedDocIds"]),
                expected_keywords=tuple(row.get("expectedKeywords", [])),
                ground_truth=row.get("groundTruth", ""),
            )
        )
    return items


def _reciprocal_rank(doc_ids: list[str], expected: set[str]) -> float:
    for rank, doc_id in enumerate(doc_ids, start=1):
        if doc_id in expected:
            return 1.0 / rank
    return 0.0


async def evaluate(service: RagService, items: list[QaItem], k: int = 4) -> dict:
    rows = []
    for item in items:
        result = await service.ask(item.question, k)
        expected = set(item.expected_doc_ids)
        retrieved = [source["docId"] for source in result["sources"]]
        cited = [source["docId"] for source in result["sources"] if source.get("cited")]
        answer = normalize(result["answer"])
        keyword_hits = [keyword for keyword in item.expected_keywords if normalize(keyword) in answer]
        rows.append(
            {
                "id": item.item_id,
                "question": item.question,
                "hit": bool(expected & set(retrieved)),
                "top1": bool(retrieved) and retrieved[0] in expected,
                "reciprocalRank": _reciprocal_rank(retrieved, expected),
                "sourceAccuracy": (sum(1 for doc_id in cited if doc_id in expected) / len(cited)) if cited else 0.0,
                "keywordRecall": (len(keyword_hits) / len(item.expected_keywords)) if item.expected_keywords else 1.0,
                "grounded": result["grounded"],
                "model": result["model"],
                "retrieved": retrieved,
                "cited": cited,
                "answer": result["answer"],
                "contexts": [source["text"] for source in result["sources"]],
                "groundTruth": item.ground_truth,
            }
        )
    count = len(rows) or 1
    summary = {
        "questions": len(rows),
        "k": k,
        "hitRateAtK": round(sum(row["hit"] for row in rows) / count, 4),
        "top1Accuracy": round(sum(row["top1"] for row in rows) / count, 4),
        "mrr": round(sum(row["reciprocalRank"] for row in rows) / count, 4),
        "sourceAccuracy": round(sum(row["sourceAccuracy"] for row in rows) / count, 4),
        "keywordRecall": round(sum(row["keywordRecall"] for row in rows) / count, 4),
        "groundedRate": round(sum(row["grounded"] for row in rows) / count, 4),
        "embedder": service.embedder.name,
        "vectorStore": service.store.name,
        "llm": service.llm.model,
    }
    return {"summary": summary, "rows": rows}


def ragas_rows(report: dict) -> list[dict]:
    return [
        {
            "user_input": row["question"],
            "response": row["answer"],
            "retrieved_contexts": row["contexts"],
            "reference": row["groundTruth"],
        }
        for row in report["rows"]
    ]
