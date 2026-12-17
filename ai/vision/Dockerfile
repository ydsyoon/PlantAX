FROM python:3.14-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    YOLO_CONFIG_DIR=/app/.ultralytics \
    YOLO_OFFLINE=1

WORKDIR /app

RUN pip install torch==2.15.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu

COPY vision/pyproject.toml ./pyproject.toml
COPY vision/plantax_vision ./plantax_vision
RUN pip install . \
    && pip uninstall -y opencv-python \
    && pip install --no-deps --force-reinstall opencv-python-headless==5.1.0.95 \
    && rm -rf build *.egg-info

RUN mkdir -p /opt/models /tmp/ultralytics-build \
    && cd /opt/models \
    && YOLO_CONFIG_DIR=/tmp/ultralytics-build YOLO_OFFLINE=0 python -c "from ultralytics import YOLO; YOLO('yolo26n.pt')" \
    && test -s /opt/models/yolo26n.pt \
    && rm -rf /tmp/ultralytics-build

COPY vision/labeling ./labeling
COPY vision/training ./training

RUN useradd --system --uid 10001 --home-dir /app --shell /usr/sbin/nologin plantax \
    && mkdir -p /app/data/snapshots /app/.ultralytics \
    && chown -R plantax:plantax /app

USER plantax

ENV PORT=8205 \
    YOLO_WEIGHTS=/opt/models/yolo26n.pt \
    SNAPSHOT_DIR=/app/data/snapshots \
    MQTT_HOST=hivemq \
    MQTT_PORT=1883

EXPOSE 8205

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD ["python", "-c", "import sys, urllib.request; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8205/health', timeout=4).status == 200 else 1)"]

CMD ["python", "-m", "plantax_vision"]
