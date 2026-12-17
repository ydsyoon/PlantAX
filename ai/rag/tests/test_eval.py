import asyncio
from pathlib import Path

from plantax_rag.evaluation import evaluate, load_qa, ragas_rows

QA_PATH = Path(__file__).resolve().parent.parent / "eval" / "qa.jsonl"


def test_retrieval_eval_meets_baseline_with_hash_embedder(service):
    items = load_qa(QA_PATH)
    assert len(items) >= 15
    report = asyncio.run(evaluate(service, items, 4))
    summary = report["summary"]
    assert summary["hitRateAtK"] >= 0.9
    assert summary["mrr"] >= 0.75
    assert summary["groundedRate"] >= 0.9
    assert summary["sourceAccuracy"] >= 0.5
    assert summary["keywordRecall"] >= 0.7
    rows = ragas_rows(report)
    assert set(rows[0]) == {"user_input", "response", "retrieved_contexts", "reference"}
