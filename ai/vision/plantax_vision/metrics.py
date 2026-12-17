from prometheus_client import Counter, Gauge, Histogram

FRAMES = Counter("plantax_vision_frames_total", "Frames analysed", ["endpoint", "person_source"])
INFERENCE_SECONDS = Histogram(
    "plantax_vision_inference_seconds",
    "Frame analysis latency",
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5),
)
VIOLATIONS = Counter("plantax_vision_violations_total", "PPE violation events", ["camera_id", "violation"])
MQTT_PUBLISHED = Counter("plantax_vision_mqtt_messages_total", "MQTT publish attempts", ["result"])
MQTT_CONNECTED = Gauge("plantax_vision_mqtt_connected", "1 when the MQTT client is connected")
