import { describe, expect, it, vi } from "vitest";
import { alarmTargetOf, createLiveStore, equipmentFromZone, initialLiveState, liveReducer, RECENT_EVENT_LIMIT, type LiveState } from "./liveStore";
import type { AnomalyEvent, GasAlarm, LiveEnvelope } from "../domain/types";

const anomalyEnvelope = (severity: AnomalyEvent["severity"], ts: number, eventId = `a-${ts}`): LiveEnvelope => ({
  kind: "ANOMALY",
  ts,
  payload: { eventId, ts, equipmentId: "P-101", score: 0.8, severity, rulHours: 20, contributions: [] }
});

const gasEnvelope = (state: GasAlarm["state"], level: GasAlarm["level"], ts: number): LiveEnvelope => ({
  kind: "GAS_ALARM",
  ts,
  payload: { alarmId: `g-${ts}`, ts, detectorId: "GD-101", gas: "H2S", value: 12, unit: "ppm", level, threshold: 10, state }
});

describe("liveReducer", () => {
  it("stores snapshots and ignores out-of-order frames", () => {
    let state = liveReducer(initialLiveState, { type: "snapshot", snapshot: { ts: 2000, simClockH: 1, values: { "P-101.VIB": 2 } }, receivedAt: 2100 });
    state = liveReducer(state, { type: "snapshot", snapshot: { ts: 1000, simClockH: 0.5, values: { "P-101.VIB": 9 } }, receivedAt: 2200 });
    expect(state.snapshot?.ts).toBe(2000);
    expect(state.receivedAt).toBe(2100);
  });

  it("counts a tag alarm only on the transition into the out-of-range state", () => {
    const frame = (ts: number, vib: number) => ({ type: "snapshot" as const, snapshot: { ts, simClockH: 0, values: { "P-101.VIB": vib } }, receivedAt: ts });
    let state: LiveState = initialLiveState;
    state = liveReducer(state, frame(1, 2.0));
    state = liveReducer(state, frame(2, 3.5));
    state = liveReducer(state, frame(3, 3.6));
    state = liveReducer(state, frame(4, 2.0));
    state = liveReducer(state, frame(5, 3.4));
    expect(state.alarmCounts["P-101"]).toBe(2);
  });

  it("keeps the latest anomaly per equipment and counts non-normal ones", () => {
    let state = liveReducer(initialLiveState, { type: "event", envelope: anomalyEnvelope("WARNING", 10) });
    state = liveReducer(state, { type: "event", envelope: anomalyEnvelope("CRITICAL", 20) });
    state = liveReducer(state, { type: "event", envelope: anomalyEnvelope("NORMAL", 15) });
    expect(state.anomalies["P-101"].severity).toBe("CRITICAL");
    expect(state.alarmCounts["P-101"]).toBe(2);
    expect(state.recentEvents).toHaveLength(3);
  });

  it("deduplicates events by id", () => {
    const envelope = anomalyEnvelope("WARNING", 10, "same");
    let state = liveReducer(initialLiveState, { type: "event", envelope });
    state = liveReducer(state, { type: "event", envelope });
    expect(state.recentEvents).toHaveLength(1);
    expect(state.alarmCounts["P-101"]).toBe(1);
  });

  it("tracks active gas alarms and removes them when cleared", () => {
    let state = liveReducer(initialLiveState, { type: "event", envelope: gasEnvelope("RAISED", "FIRST", 1) });
    state = liveReducer(state, { type: "event", envelope: gasEnvelope("ESCALATED", "SECOND", 2) });
    expect(state.gasAlarms["GD-101:H2S"].level).toBe("SECOND");
    expect(state.alarmCounts["GD-101"]).toBe(2);
    state = liveReducer(state, { type: "event", envelope: gasEnvelope("CLEARED", "NORMAL", 3) });
    expect(state.gasAlarms["GD-101:H2S"]).toBeUndefined();
    expect(state.alarmCounts["GD-101"]).toBe(2);
  });

  it("seeds history in chronological order and caps recent events", () => {
    const envelopes = Array.from({ length: RECENT_EVENT_LIMIT + 10 }, (_, index) => anomalyEnvelope("WARNING", 1000 - index));
    const state = liveReducer(initialLiveState, { type: "seedEvents", envelopes });
    expect(state.recentEvents).toHaveLength(RECENT_EVENT_LIMIT);
    expect(state.recentEvents[0].ts).toBe(1000);
    expect(state.anomalies["P-101"].ts).toBe(1000);
  });

  it("resets alarm counts and reports connection changes", () => {
    let state = liveReducer(initialLiveState, { type: "event", envelope: anomalyEnvelope("WARNING", 1) });
    state = liveReducer(state, { type: "resetAlarmCounts" });
    expect(state.alarmCounts).toEqual({});
    const same = liveReducer(state, { type: "connection", status: "idle" });
    expect(same).toBe(state);
    expect(liveReducer(state, { type: "connection", status: "open" }).connection).toBe("open");
  });
});

describe("alarm targets", () => {
  it("maps PPE zones and failed gas tests to equipment", () => {
    expect(equipmentFromZone("P-101 정비구역")).toBe("P-101");
    expect(equipmentFromZone("야적장")).toBeNull();
    expect(alarmTargetOf({ kind: "PPE", ts: 1, payload: { eventId: "p", zone: "H-101 버너 구역" } })).toBe("H-101");
    expect(alarmTargetOf({ kind: "PLANT_EVENT", ts: 1, payload: { type: "GAS_TEST", equipmentId: "P-101", payload: { result: "FAIL" } } })).toBe("P-101");
    expect(alarmTargetOf({ kind: "PLANT_EVENT", ts: 1, payload: { type: "WO_CREATED", equipmentId: "P-101" } })).toBeNull();
    expect(alarmTargetOf({ kind: "SOFTSENSOR", ts: 1, payload: {} })).toBeNull();
  });
});

describe("createLiveStore", () => {
  it("notifies subscribers only on state changes", () => {
    const store = createLiveStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.dispatch({ type: "connection", status: "idle" });
    expect(listener).not.toHaveBeenCalled();
    store.dispatch({ type: "connection", status: "open" });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.dispatch({ type: "connection", status: "closed" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
