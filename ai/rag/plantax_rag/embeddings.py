import hashlib
import logging
import math
from collections import Counter
from typing import Protocol

import httpx

from .settings import Settings
from .text import HANGUL_PATTERN, lexical_features, word_tokens

log = logging.getLogger(__name__)

HASH_DIMENSIONS = 384


class Embedder(Protocol):
    name: str
    dimensions: int

    def embed_documents(self, texts: list[str]) -> list[list[float]]: ...

    def embed_query(self, text: str) -> list[float]: ...


class HashEmbedder:
    def __init__(self, dimensions: int = HASH_DIMENSIONS) -> None:
        self.dimensions = dimensions
        self.name = f"hash-ngram-{dimensions}"

    def _vector(self, text: str) -> list[float]:
        weights: Counter[str] = Counter()
        for feature in lexical_features(text):
            weights[f"f:{feature}"] += 1.0
        for token in word_tokens(text):
            if not HANGUL_PATTERN.search(token) and len(token) > 1:
                weights[f"w:{token}"] += 1.0
        vector = [0.0] * self.dimensions
        for feature, count in weights.items():
            digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
            value = int.from_bytes(digest, "big")
            index = value % self.dimensions
            sign = 1.0 if (value >> 63) & 1 else -1.0
            vector[index] += sign * (1.0 + math.log(count))
        norm = math.sqrt(sum(component * component for component in vector))
        if norm == 0.0:
            return vector
        return [component / norm for component in vector]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._vector(text) for text in texts]

    def embed_query(self, text: str) -> list[float]:
        return self._vector(text)


class OllamaEmbedder:
    def __init__(
        self,
        base_url: str,
        model: str,
        timeout_s: float = 30.0,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.name = f"ollama:{model}"
        self.dimensions = 0
        self._client = httpx.Client(timeout=timeout_s, transport=transport)

    def _embed(self, inputs: list[str]) -> list[list[float]]:
        response = self._client.post(f"{self.base_url}/api/embed", json={"model": self.model, "input": inputs})
        response.raise_for_status()
        embeddings = response.json().get("embeddings") or []
        if len(embeddings) != len(inputs):
            raise RuntimeError("ollama returned an unexpected number of embeddings")
        if embeddings:
            self.dimensions = len(embeddings[0])
        return [[float(value) for value in embedding] for embedding in embeddings]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        batch_size = 16
        for start in range(0, len(texts), batch_size):
            batch = [f"search_document: {text}" for text in texts[start : start + batch_size]]
            vectors.extend(self._embed(batch))
        return vectors

    def embed_query(self, text: str) -> list[float]:
        return self._embed([f"search_query: {text}"])[0]


def build_embedder(settings: Settings, transport: httpx.BaseTransport | None = None) -> Embedder:
    if settings.embedder == "hash":
        return HashEmbedder()
    candidate = OllamaEmbedder(settings.ollama_base_url, settings.embed_model, settings.embed_timeout_s, transport)
    try:
        candidate.embed_query("연결 확인")
        log.info("embedder %s ready (%d dims)", candidate.name, candidate.dimensions)
        return candidate
    except Exception as error:
        if settings.embedder == "ollama":
            raise
        log.warning("ollama embedder unavailable (%s); falling back to deterministic hash embedder", error)
        return HashEmbedder()
