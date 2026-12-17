import os
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str) -> str:
    value = os.environ.get(name)
    return default if value is None or value == "" else value


def _env_float(name: str, default: float) -> float:
    return float(_env(name, str(default)))


def _env_int(name: str, default: int) -> int:
    return int(_env(name, str(default)))


def _default_corpus_dir() -> str:
    return str(Path(__file__).resolve().parent.parent / "corpus")


@dataclass(frozen=True)
class Settings:
    port: int = 8204
    vector_store: str = "oracle"
    oracle_dsn: str = "oracle:1521/FREEPDB1"
    oracle_user: str = "rag"
    oracle_password: str = "plantax"
    oracle_table: str = "DOC_CHUNK"
    oracle_connect_timeout_s: float = 90.0
    ollama_base_url: str = "http://ollama:11434"
    llm_provider: str = "ollama"
    llm_model: str = "qwen3:1.7b"
    llm_timeout_s: float = 120.0
    embed_model: str = "nomic-embed-text"
    embedder: str = "auto"
    embed_timeout_s: float = 30.0
    github_token: str = ""
    github_models_model: str = "openai/gpt-4.1-mini"
    github_models_url: str = "https://models.github.ai/inference/chat/completions"
    corpus_dir: str = field(default_factory=_default_corpus_dir)
    candidate_multiplier: int = 4
    citation_support_threshold: float = 0.35
    min_relevance: float = 0.12
    auto_ingest: bool = True

    @property
    def active_llm_model(self) -> str:
        if self.llm_provider == "github":
            return self.github_models_model
        if self.llm_provider == "ollama":
            return self.llm_model
        return "extractive"

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            port=_env_int("PORT", 8204),
            vector_store=_env("VECTOR_STORE", "oracle").lower(),
            oracle_dsn=_env("ORACLE_DSN", "oracle:1521/FREEPDB1"),
            oracle_user=_env("ORACLE_USER", "rag"),
            oracle_password=_env("ORACLE_PASSWORD", "plantax"),
            oracle_table=_env("ORACLE_TABLE", "DOC_CHUNK").upper(),
            oracle_connect_timeout_s=_env_float("ORACLE_CONNECT_TIMEOUT_S", 90.0),
            ollama_base_url=_env("OLLAMA_BASE_URL", "http://ollama:11434").rstrip("/"),
            llm_provider=_env("LLM_PROVIDER", "ollama").lower(),
            llm_model=_env("LLM_MODEL", "qwen3:1.7b"),
            llm_timeout_s=_env_float("LLM_TIMEOUT_S", 120.0),
            embed_model=_env("EMBED_MODEL", "nomic-embed-text"),
            embedder=_env("EMBEDDER", "auto").lower(),
            embed_timeout_s=_env_float("EMBED_TIMEOUT_S", 30.0),
            github_token=_env("GITHUB_TOKEN", ""),
            github_models_model=_env("GITHUB_MODELS_MODEL", "openai/gpt-4.1-mini"),
            github_models_url=_env("GITHUB_MODELS_URL", "https://models.github.ai/inference/chat/completions"),
            corpus_dir=_env("CORPUS_DIR", _default_corpus_dir()),
            candidate_multiplier=_env_int("CANDIDATE_MULTIPLIER", 4),
            citation_support_threshold=_env_float("CITATION_SUPPORT_THRESHOLD", 0.35),
            min_relevance=_env_float("MIN_RELEVANCE", 0.12),
            auto_ingest=_env("AUTO_INGEST", "true").lower() in ("1", "true", "yes"),
        )
