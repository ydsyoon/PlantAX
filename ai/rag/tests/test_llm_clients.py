import asyncio
import json

import httpx
import pytest

from plantax_rag.embeddings import HashEmbedder, OllamaEmbedder, build_embedder
from plantax_rag.llm import GitHubModelsChatModel, LlmUnavailable, OllamaChatModel, ThinkFilter
from plantax_rag.settings import Settings

MESSAGES = [{"role": "user", "content": "질문"}]


def run(coroutine):
    return asyncio.run(coroutine)


def test_ollama_complete_strips_thinking_and_sends_payload():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"message": {"content": "<think>고민</think>답변입니다 [1]."}})

    model = OllamaChatModel("http://ollama:11434", "qwen3:1.7b", transport=httpx.MockTransport(handler))
    assert run(model.complete(MESSAGES, json_mode=True)) == "답변입니다 [1]."
    assert seen["model"] == "qwen3:1.7b" and seen["stream"] is False and seen["format"] == "json"
    assert seen["think"] is False


def test_ollama_stream_parses_ndjson():
    lines = [
        {"message": {"content": "<thi"}},
        {"message": {"content": "nk>x</think>가스"}},
        {"message": {"content": "측정"}},
        {"message": {"content": ""}, "done": True},
    ]
    body = "\n".join(json.dumps(line, ensure_ascii=False) for line in lines)
    transport = httpx.MockTransport(lambda request: httpx.Response(200, text=body))
    model = OllamaChatModel("http://ollama:11434", "qwen3:1.7b", transport=transport)

    async def collect():
        return [piece async for piece in model.stream(MESSAGES)]

    assert "".join(run(collect())) == "가스측정"


def test_ollama_connection_error_raises_llm_unavailable():
    def handler(request):
        raise httpx.ConnectError("refused")

    model = OllamaChatModel("http://ollama:11434", "qwen3:1.7b", transport=httpx.MockTransport(handler))
    with pytest.raises(LlmUnavailable):
        run(model.complete(MESSAGES))


def test_github_models_complete_and_stream():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["authorization"]
        seen["url"] = str(request.url)
        payload = json.loads(request.content)
        if payload["stream"]:
            chunks = [
                'data: {"choices":[{"delta":{"content":"안전"}}]}',
                'data: {"choices":[{"delta":{"content":"모"}}]}',
                "data: [DONE]",
            ]
            return httpx.Response(200, text="\n\n".join(chunks))
        return httpx.Response(200, json={"choices": [{"message": {"content": "답 [1]."}}]})

    model = GitHubModelsChatModel(
        "https://models.github.ai/inference/chat/completions",
        "token-for-test",
        "openai/gpt-4.1-mini",
        transport=httpx.MockTransport(handler),
    )
    assert run(model.complete(MESSAGES)) == "답 [1]."
    assert seen["auth"] == "Bearer token-for-test"
    assert seen["url"].endswith("/inference/chat/completions")

    async def collect():
        return [piece async for piece in model.stream(MESSAGES)]

    assert "".join(run(collect())) == "안전모"


def test_github_models_without_token_is_unavailable():
    model = GitHubModelsChatModel("https://models.github.ai/inference/chat/completions", "", "openai/gpt-4.1-mini")
    with pytest.raises(LlmUnavailable):
        run(model.complete(MESSAGES))


def test_think_filter_handles_split_tags():
    think_filter = ThinkFilter()
    output = "".join(think_filter.feed(piece) for piece in ["앞", "<th", "ink>숨김</thi", "nk>뒤"])
    assert output == "앞뒤"


def test_ollama_embedder_and_fallback():
    def handler(request: httpx.Request) -> httpx.Response:
        payload = json.loads(request.content)
        assert payload["input"][0].startswith("search_")
        return httpx.Response(200, json={"embeddings": [[0.1] * 768 for _ in payload["input"]]})

    embedder = OllamaEmbedder("http://ollama:11434", "nomic-embed-text", transport=httpx.MockTransport(handler))
    assert len(embedder.embed_query("질문")) == 768
    assert embedder.name == "ollama:nomic-embed-text"

    def down(request):
        raise httpx.ConnectError("down")

    settings = Settings(embedder="auto")
    fallback = build_embedder(settings, transport=httpx.MockTransport(down))
    assert isinstance(fallback, HashEmbedder)
