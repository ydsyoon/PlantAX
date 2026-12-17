import json
import logging
import threading
from typing import Protocol

log = logging.getLogger(__name__)

TOPIC_TEMPLATE = "plantax/vision/ppe/{camera_id}"


def topic_for(camera_id: str) -> str:
    return TOPIC_TEMPLATE.format(camera_id=camera_id)


class EventPublisher(Protocol):
    def publish(self, camera_id: str, payload: dict) -> bool: ...

    def describe(self) -> dict: ...

    def close(self) -> None: ...


class DisabledPublisher:
    def publish(self, camera_id: str, payload: dict) -> bool:
        return False

    def describe(self) -> dict:
        return {"enabled": False, "connected": False}

    def close(self) -> None:
        return None


class MqttPublisher:
    def __init__(self, host: str, port: int, client_id: str) -> None:
        import paho.mqtt.client as mqtt

        self._mqtt = mqtt
        self.host = host
        self.port = port
        self._connected = threading.Event()
        self.published = 0
        self.failed = 0
        self.client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2, client_id=client_id)
        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.reconnect_delay_set(min_delay=1, max_delay=30)
        try:
            self.client.connect_async(host, port, keepalive=30)
            self.client.loop_start()
        except Exception as error:
            log.warning("mqtt connect to %s:%s failed, continuing without broker: %s", host, port, error)

    def _on_connect(self, client, userdata, flags, reason_code, properties) -> None:
        if not reason_code.is_failure:
            self._connected.set()
            log.info("mqtt connected to %s:%s", self.host, self.port)

    def _on_disconnect(self, client, userdata, flags, reason_code, properties) -> None:
        self._connected.clear()
        log.warning("mqtt disconnected (%s)", reason_code)

    @property
    def connected(self) -> bool:
        return self._connected.is_set()

    def publish(self, camera_id: str, payload: dict) -> bool:
        if not self.connected:
            self.failed += 1
            log.warning("mqtt not connected; event %s kept locally only", payload.get("eventId"))
            return False
        info = self.client.publish(topic_for(camera_id), json.dumps(payload, ensure_ascii=False), qos=1)
        if info.rc != self._mqtt.MQTT_ERR_SUCCESS:
            self.failed += 1
            log.warning("mqtt publish failed rc=%s", info.rc)
            return False
        self.published += 1
        return True

    def describe(self) -> dict:
        return {
            "enabled": True,
            "connected": self.connected,
            "host": self.host,
            "port": self.port,
            "published": self.published,
            "failed": self.failed,
        }

    def close(self) -> None:
        try:
            self.client.disconnect()
            self.client.loop_stop()
        except Exception:
            log.debug("mqtt close ignored", exc_info=True)
