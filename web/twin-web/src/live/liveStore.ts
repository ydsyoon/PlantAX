import { tagDeviation } from "../domain/visualState";
import type { AnomalyEvent, GasAlarm, LiveEnvelope, PlantEvent, PpeViolation, TagSnapshot } from "../domain/types";
import { equipmentOfTag } from "../domain/tags";

export type ConnectionStatus = "idle" | "connecting" | "open" | "closed" | "error" | "mock";

export interface LiveState {
  connection: ConnectionStatus;
  snapshot: TagSnapshot | null;
  receivedAt: number | null;
  anomalies: Record<string, AnomalyEvent>;
  gasAlarms: Record<string, GasAlarm>;
  alarmCounts: Record<string, number>;
  outOfRange: Record<string, boolean>;
  recentEvents: LiveEnvelope[];
  seenEventIds: Record<string, true>;
}

export type LiveAction =
  | { type: "connection"; status: ConnectionStatus }
  | { type: "snapshot"; snapshot: TagSnapshot; receivedAt: number }
  | { type: "event"; envelope: LiveEnvelope }
  | { type: "seedEvents"; envelopes: LiveEnvelope[] }
  | { type: "resetAlarmCounts" };

export const RECENT_EVENT_LIMIT = 50;
export const SEEN_EVENT_LIMIT = 500;

export const initialLiveState: LiveState = {
  connection: "idle",
  snapshot: null,
  receivedAt: null,
  anomalies: {},
  gasAlarms: {},
  alarmCounts: {},
  outOfRange: {},
  recentEvents: [],
  seenEventIds: {}
};

const EQUIPMENT_PATTERN = /\b([A-Z]{1,2}-\d{3}[A-Z]?)\b/;

export function equipmentFromZone(zone: string | undefined): string | null {
  if (!zone) {
    return null;
  }
  const match = EQUIPMENT_PATTERN.exec(zone);
  return match ? match[1] : null;
}

export function eventIdentity(envelope: LiveEnvelope): string | null {
  const payload = envelope.payload as Record<string, unknown> | null;
  if (!payload) {
    return null;
  }
  const id = payload.eventId ?? payload.alarmId;
  return typeof id === "string" ? `${envelope.kind}:${id}` : null;
}

export function alarmTargetOf(envelope: LiveEnvelope): string | null {
  switch (envelope.kind) {
    case "ANOMALY": {
      const anomaly = envelope.payload as AnomalyEvent;
      return anomaly.severity !== "NORMAL" ? anomaly.equipmentId : null;
    }
    case "GAS_ALARM": {
      const alarm = envelope.payload as GasAlarm;
      return alarm.state === "CLEARED" ? null : alarm.detectorId;
    }
    case "PPE": {
      const violation = envelope.payload as PpeViolation;
      return equipmentFromZone(violation.zone);
    }
    case "PLANT_EVENT": {
      const event = envelope.payload as PlantEvent;
      const alarming = event.type === "INCIDENT" || (event.type === "GAS_TEST" && event.payload?.result === "FAIL");
      return alarming && event.equipmentId ? event.equipmentId : null;
    }
    default:
      return null;
  }
}

function increment(counts: Record<string, number>, key: string | null): Record<string, number> {
  if (!key) {
    return counts;
  }
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

function trimSeen(seen: Record<string, true>, recent: LiveEnvelope[]): Record<string, true> {
  const keys = Object.keys(seen);
  if (keys.length <= SEEN_EVENT_LIMIT) {
    return seen;
  }
  const keep: Record<string, true> = {};
  for (const envelope of recent) {
    const id = eventIdentity(envelope);
    if (id) {
      keep[id] = true;
    }
  }
  return keep;
}

function applyEvent(state: LiveState, envelope: LiveEnvelope): LiveState {
  const identity = eventIdentity(envelope);
  if (identity && state.seenEventIds[identity]) {
    return state;
  }
  let anomalies = state.anomalies;
  let gasAlarms = state.gasAlarms;
  if (envelope.kind === "ANOMALY") {
    const anomaly = envelope.payload as AnomalyEvent;
    const existing = anomalies[anomaly.equipmentId];
    if (!existing || existing.ts <= anomaly.ts) {
      anomalies = { ...anomalies, [anomaly.equipmentId]: anomaly };
    }
  } else if (envelope.kind === "GAS_ALARM") {
    const alarm = envelope.payload as GasAlarm;
    const key = `${alarm.detectorId}:${alarm.gas}`;
    if (alarm.state === "CLEARED") {
      const next = { ...gasAlarms };
      delete next[key];
      gasAlarms = next;
    } else {
      gasAlarms = { ...gasAlarms, [key]: alarm };
    }
  }
  const recentEvents = [envelope, ...state.recentEvents].slice(0, RECENT_EVENT_LIMIT);
  const seenEventIds = identity ? trimSeen({ ...state.seenEventIds, [identity]: true }, recentEvents) : state.seenEventIds;
  return {
    ...state,
    anomalies,
    gasAlarms,
    alarmCounts: increment(state.alarmCounts, alarmTargetOf(envelope)),
    recentEvents,
    seenEventIds
  };
}

function applySnapshot(state: LiveState, snapshot: TagSnapshot, receivedAt: number): LiveState {
  if (state.snapshot && snapshot.ts < state.snapshot.ts) {
    return state;
  }
  let alarmCounts = state.alarmCounts;
  const outOfRange: Record<string, boolean> = {};
  for (const [tagName, value] of Object.entries(snapshot.values)) {
    const deviation = tagDeviation(tagName, value);
    const isOut = deviation !== null && deviation.severity !== "NORMAL";
    outOfRange[tagName] = isOut;
    if (isOut && !state.outOfRange[tagName]) {
      alarmCounts = increment(alarmCounts, equipmentOfTag(tagName));
    }
  }
  return { ...state, snapshot, receivedAt, outOfRange, alarmCounts };
}

export function liveReducer(state: LiveState, action: LiveAction): LiveState {
  switch (action.type) {
    case "connection":
      return state.connection === action.status ? state : { ...state, connection: action.status };
    case "snapshot":
      return applySnapshot(state, action.snapshot, action.receivedAt);
    case "event":
      return applyEvent(state, action.envelope);
    case "seedEvents":
      return [...action.envelopes].sort((a, b) => a.ts - b.ts).reduce(applyEvent, state);
    case "resetAlarmCounts":
      return { ...state, alarmCounts: {} };
    default:
      return state;
  }
}

export type Listener = () => void;

export interface Store<S, A> {
  getState(): S;
  dispatch(action: A): void;
  subscribe(listener: Listener): () => void;
}

export function createStore<S, A>(reducer: (state: S, action: A) => S, initialState: S): Store<S, A> {
  let state = initialState;
  const listeners = new Set<Listener>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = reducer(state, action);
      if (next !== state) {
        state = next;
        listeners.forEach((listener) => listener());
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export function createLiveStore(initial: LiveState = initialLiveState): Store<LiveState, LiveAction> {
  return createStore(liveReducer, initial);
}
