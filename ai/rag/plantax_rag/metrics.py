from prometheus_client import Counter, Gauge, Histogram

REQUESTS = Counter("plantax_rag_requests_total", "RAG API requests", ["endpoint", "status"])
LATENCY = Histogram(
    "plantax_rag_request_seconds",
    "RAG request latency",
    ["endpoint"],
    buckets=(0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60, 120),
)
LLM_FALLBACKS = Counter("plantax_rag_llm_fallback_total", "Extractive fallbacks after LLM failure", ["reason"])
GROUNDED = Counter("plantax_rag_answers_total", "Answers by grounding verdict", ["grounded"])
CHUNKS = Gauge("plantax_rag_chunks", "Indexed chunks for the active embedder")
