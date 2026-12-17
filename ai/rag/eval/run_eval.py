import argparse
import asyncio
import json
import sys
from dataclasses import replace
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from plantax_rag.evaluation import evaluate, load_qa, ragas_rows
from plantax_rag.service import RagService
from plantax_rag.settings import Settings


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="PlantAX RAG retrieval and grounding evaluation")
    parser.add_argument("--qa", default=str(Path(__file__).with_name("qa.jsonl")))
    parser.add_argument("--k", type=int, default=4)
    parser.add_argument("--use-env", action="store_true", help="use VECTOR_STORE/EMBEDDER/LLM_PROVIDER from environment")
    parser.add_argument("--out", help="write the full JSON report to this path")
    parser.add_argument("--ragas-out", help="write RAGAS-compatible JSONL rows to this path")
    parser.add_argument("--min-hit-rate", type=float, default=0.0)
    return parser.parse_args()


async def run(args: argparse.Namespace) -> int:
    settings = Settings.from_env()
    if not args.use_env:
        settings = replace(settings, vector_store="memory", embedder="hash", llm_provider="none")
    service = await asyncio.to_thread(RagService.from_settings, settings)
    await asyncio.to_thread(service.ingest)
    report = await evaluate(service, load_qa(args.qa), args.k)
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))
    for row in report["rows"]:
        if not row["hit"]:
            print(f"MISS {row['id']}: {row['question']} -> {row['retrieved']}")
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    if args.ragas_out:
        lines = [json.dumps(row, ensure_ascii=False) for row in ragas_rows(report)]
        Path(args.ragas_out).write_text("\n".join(lines) + "\n", encoding="utf-8")
    return 0 if report["summary"]["hitRateAtK"] >= args.min_hit_rate else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run(parse_args())))
