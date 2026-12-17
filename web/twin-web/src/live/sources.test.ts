import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "@stomp/stompjs";
import { MockPlant } from "../mock/mockPlant";
import type { LiveAction } from "./liveStore";
import { EVENTS_TOPIC, parseFrame, startMockSource, startStompSource, TAGS_TOPIC } from "./sources";

afterEach(() => {
  vi.useRealTimers();
});

describe("startStompSource", () => {
  it("sends the bearer token and dispatches tag and event frames", async () => {
    const handlers = new Map<string, (message: { body: string }) => void>();
    const fake = {
      connectHeaders: {} as Record<string, string>,
      beforeConnect: undefined as undefined | (() => Promise<void>),
      onConnect: undefined as undefined | (() => void),
      onWebSocketClose: undefined as undefined | (() => void),
      onStompError: undefined as undefined | (() => void),
      subscribe: vi.fn((topic: string, handler: (message: { body: string }) => void) => {
        handlers.set(topic, handler);
      }),
      activate: vi.fn(),
      deactivate: vi.fn(async () => undefined)
    };
    const actions: LiveAction[] = [];
    let brokerUrl = "";
    const stop = startStompSource((action) => actions.push(action), {
      wsUrl: "ws://gw/ws",
      getAccessToken: async () => "jwt",
      createClient: (config) => {
        brokerUrl = config?.brokerURL ?? "";
        return fake as unknown as Client;
      }
    });
    expect(brokerUrl).toBe("ws://gw/ws");
    expect(fake.activate).toHaveBeenCalled();
    await fake.beforeConnect?.();
    expect(fake.connectHeaders).toEqual({ Authorization: "Bearer jwt" });
    fake.onConnect?.();
    handlers.get(TAGS_TOPIC)?.({ body: JSON.stringify({ ts: 1, simClockH: 0, values: { "P-101.VIB": 2 } }) });
    handlers.get(TAGS_TOPIC)?.({ body: "not json" });
    handlers.get(EVENTS_TOPIC)?.({ body: JSON.stringify({ kind: "ANOMALY", ts: 2, payload: {} }) });
    fake.onWebSocketClose?.();
    expect(actions.map((action) => action.type)).toEqual(["connection", "connection", "snapshot", "event", "connection"]);
    stop();
    expect(fake.deactivate).toHaveBeenCalled();
  });

  it("parses frames defensively", () => {
    expect(parseFrame({ body: "{\"a\":1}" })).toEqual({ a: 1 });
    expect(parseFrame({ body: "{" })).toBeNull();
  });
});

describe("startMockSource", () => {
  it("emits seed events and a snapshot every interval", () => {
    vi.useFakeTimers();
    const actions: LiveAction[] = [];
    const stop = startMockSource((action) => actions.push(action), new MockPlant({ scheduledLeaks: false }), 1000);
    expect(actions.slice(0, 3).map((action) => action.type)).toEqual(["connection", "seedEvents", "snapshot"]);
    vi.advanceTimersByTime(3000);
    expect(actions.filter((action) => action.type === "snapshot")).toHaveLength(4);
    stop();
    vi.advanceTimersByTime(3000);
    expect(actions.filter((action) => action.type === "snapshot")).toHaveLength(4);
  });
});
