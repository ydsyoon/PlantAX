import json
import os
import threading
import time
import uuid

import pytest

from plantax_vision.mqtt import MqttPublisher, topic_for


def test_topic_format():
    assert topic_for("CAM-01") == "plantax/vision/ppe/CAM-01"


def test_unreachable_broker_does_not_raise():
    publisher = MqttPublisher("127.0.0.1", 1, f"test-{uuid.uuid4()}")
    try:
        assert publisher.publish("CAM-01", {"eventId": "x"}) is False
        description = publisher.describe()
        assert description["connected"] is False and description["failed"] == 1
    finally:
        publisher.close()


@pytest.mark.mqtt
@pytest.mark.skipif(not os.environ.get("MQTT_TEST_HOST"), reason="MQTT_TEST_HOST not set")
def test_publish_reaches_real_broker():
    import paho.mqtt.client as mqtt

    host = os.environ["MQTT_TEST_HOST"]
    port = int(os.environ.get("MQTT_TEST_PORT", "1883"))
    received: list[tuple[str, dict, int]] = []
    ready = threading.Event()
    arrived = threading.Event()

    def on_connect(client, userdata, flags, reason_code, properties):
        client.subscribe("plantax/vision/ppe/#", qos=1)

    def on_subscribe(client, userdata, mid, reason_codes, properties):
        ready.set()

    def on_message(client, userdata, message):
        received.append((message.topic, json.loads(message.payload), message.qos))
        arrived.set()

    subscriber = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2, client_id=f"sub-{uuid.uuid4()}")
    subscriber.on_connect = on_connect
    subscriber.on_subscribe = on_subscribe
    subscriber.on_message = on_message
    subscriber.connect(host, port)
    subscriber.loop_start()
    publisher = MqttPublisher(host, port, f"pub-{uuid.uuid4()}")
    try:
        assert ready.wait(10)
        deadline = time.time() + 10
        while not publisher.connected and time.time() < deadline:
            time.sleep(0.1)
        assert publisher.publish("CAM-01", {"eventId": "e-1", "violation": "NO_HELMET"}) is True
        assert arrived.wait(10)
        topic, payload, qos = received[0]
        assert topic == "plantax/vision/ppe/CAM-01"
        assert payload["violation"] == "NO_HELMET"
        assert qos == 1
    finally:
        publisher.close()
        subscriber.loop_stop()
        subscriber.disconnect()
