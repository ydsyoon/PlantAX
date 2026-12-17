FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY rag/pyproject.toml ./pyproject.toml
COPY rag/plantax_rag ./plantax_rag
RUN pip install . && rm -rf build *.egg-info

COPY rag/corpus ./corpus
COPY rag/eval ./eval

RUN useradd --system --uid 10001 --home-dir /app --shell /usr/sbin/nologin plantax \
    && chown -R plantax:plantax /app

USER plantax

ENV PORT=8204 \
    CORPUS_DIR=/app/corpus \
    VECTOR_STORE=oracle \
    ORACLE_DSN=oracle:1521/FREEPDB1 \
    ORACLE_USER=rag \
    OLLAMA_BASE_URL=http://ollama:11434 \
    LLM_PROVIDER=ollama \
    LLM_MODEL=qwen3:1.7b \
    EMBED_MODEL=nomic-embed-text

EXPOSE 8204

HEALTHCHECK --interval=15s --timeout=5s --start-period=150s --retries=5 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8204/health', timeout=4).status == 200 else 1)"]

CMD ["python", "-m", "plantax_rag"]
