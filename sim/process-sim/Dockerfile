FROM python:3.14-slim AS builder

ENV PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /build
RUN python -m venv /opt/venv
ENV PATH=/opt/venv/bin:$PATH

COPY sim/process-sim/pyproject.toml sim/process-sim/README.md ./
COPY sim/process-sim/scripts ./scripts
COPY sim/process-sim/src ./src
COPY proto /proto

RUN pip install grpcio-tools==1.86.1 \
    && python scripts/generate_proto.py --proto-root /proto --out src \
    && pip install . \
    && pip uninstall -y grpcio-tools

FROM python:3.14-slim

ENV PATH=/opt/venv/bin:$PATH \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    SIM_SEED=42 \
    SIM_TIME_SCALE=60

RUN groupadd --system --gid 10001 plantax \
    && useradd --system --uid 10001 --gid plantax --no-create-home --shell /usr/sbin/nologin plantax

COPY --from=builder /opt/venv /opt/venv

USER 10001:10001
WORKDIR /app

EXPOSE 8100 50051 5020

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8100/health', timeout=4).status == 200 else 1)"]

CMD ["process-sim"]
