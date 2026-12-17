import { Client, type IMessage } from "@stomp/stompjs";
import type { LiveEnvelope, TagSnapshot } from "../domain/types";
import type { MockPlant } from "../mock/mockPlant";
import type { LiveAction } from "./liveStore";

export type Dispatch = (action: LiveAction) => void;
export type StopSource = () => void;

export const TAGS_TOPIC = "/topic/tags";
export const EVENTS_TOPIC = "/topic/events";

export function parseFrame<T>(message: Pick<IMessage, "body">): T | null {
  try {
    return JSON.parse(message.body) as T;
  } catch {
    return null;
  }
}

export interface StompSourceOptions {
  wsUrl: string;
  getAccessToken: () => Promise<string | null>;
  createClient?: (client: ConstructorParameters<typeof Client>[0]) => Client;
}

export function startStompSource(dispatch: Dispatch, options: StompSourceOptions): StopSource {
  const factory = options.createClient ?? ((config) => new Client(config));
  const client = factory({
    brokerURL: options.wsUrl,
    reconnectDelay: 3000,
    heartbeatIncoming: 10_000,
    heartbeatOutgoing: 10_000
  });
  client.beforeConnect = async () => {
    dispatch({ type: "connection", status: "connecting" });
    const token = await options.getAccessToken();
    client.connectHeaders = token ? { Authorization: `Bearer ${token}` } : {};
  };
  client.onConnect = () => {
    dispatch({ type: "connection", status: "open" });
    client.subscribe(TAGS_TOPIC, (message) => {
      const snapshot = parseFrame<TagSnapshot>(message);
      if (snapshot?.values) {
        dispatch({ type: "snapshot", snapshot, receivedAt: Date.now() });
      }
    });
    client.subscribe(EVENTS_TOPIC, (message) => {
      const envelope = parseFrame<LiveEnvelope>(message);
      if (envelope?.kind) {
        dispatch({ type: "event", envelope });
      }
    });
  };
  client.onWebSocketClose = () => dispatch({ type: "connection", status: "closed" });
  client.onStompError = () => dispatch({ type: "connection", status: "error" });
  client.activate();
  return () => {
    void client.deactivate();
  };
}

export function startMockSource(dispatch: Dispatch, plant: MockPlant, intervalMs = 1000): StopSource {
  dispatch({ type: "connection", status: "mock" });
  dispatch({ type: "seedEvents", envelopes: plant.events });
  dispatch({ type: "snapshot", snapshot: plant.snapshot(), receivedAt: Date.now() });
  const timer = setInterval(() => {
    const now = Date.now();
    const events = plant.tick(now);
    const snapshot = plant.snapshot();
    dispatch({ type: "snapshot", snapshot: { ...snapshot, ts: now - Math.round(40 + Math.random() * 80) }, receivedAt: Date.now() });
    for (const envelope of events) {
      dispatch({ type: "event", envelope });
    }
  }, intervalMs);
  return () => clearInterval(timer);
}
