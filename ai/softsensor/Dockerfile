FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home --home-dir /home/plantax plantax

COPY common /src/common
RUN pip install /src/common

COPY softsensor /src/softsensor
RUN pip install /src/softsensor && rm -rf /src

WORKDIR /app
RUN mkdir -p /app/models /app/mlruns && chown -R plantax:plantax /app

USER plantax

ENV PORT=8202 \
    PLANTAX_MODEL_DIR=/app/models \
    PLANTAX_MLFLOW_LOCAL_DIR=/app/mlruns

EXPOSE 8202

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8202/health', timeout=4).status == 200 else 1)"]

CMD ["python", "-m", "plantax_softsensor"]
