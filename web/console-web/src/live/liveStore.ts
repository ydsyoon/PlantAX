import type { LiveEventEnvelope, TagSnapshot } from '../api/types'

export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'closed' | 'error'

export const HISTORY_LIMIT = 600
export const EVENT_LIMIT = 200

export interface LiveState {
  connection: ConnectionStatus
  lastTs: number | null
  simClockH: number | null
  values: Record<string, number>
  history: Record<string, Array<[number, number]>>
  events: LiveEventEnvelope[]
  snapshotCount: number
}

export type LiveAction =
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'tags'; snapshot: TagSnapshot }
  | { type: 'event'; event: LiveEventEnvelope }
  | { type: 'seedEvents'; events: LiveEventEnvelope[] }
  | { type: 'reset' }

export const initialLiveState: LiveState = {
  connection: 'idle',
  lastTs: null,
  simClockH: null,
  values: {},
  history: {},
  events: [],
  snapshotCount: 0,
}

export function eventKey(event: LiveEventEnvelope): string {
  const payload = event.payload ?? {}
  const id = payload['eventId'] ?? payload['alarmId'] ?? payload['refId'] ?? ''
  return `${event.kind}:${event.ts}:${String(id)}:${String(payload['state'] ?? '')}`
}

function mergeEvents(existing: LiveEventEnvelope[], incoming: LiveEventEnvelope[]): LiveEventEnvelope[] {
  const seen = new Set<string>()
  const merged: LiveEventEnvelope[] = []
  for (const event of [...incoming, ...existing]) {
    const key = eventKey(event)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(event)
  }
  merged.sort((left, right) => right.ts - left.ts)
  return merged.slice(0, EVENT_LIMIT)
}

function applySnapshot(state: LiveState, snapshot: TagSnapshot): LiveState {
  if (!snapshot || typeof snapshot.ts !== 'number' || !snapshot.values) return state
  if (state.lastTs !== null && snapshot.ts < state.lastTs) return state
  const history: Record<string, Array<[number, number]>> = { ...state.history }
  for (const [tag, value] of Object.entries(snapshot.values)) {
    if (typeof value !== 'number' || Number.isNaN(value)) continue
    const previous = history[tag] ?? []
    const next = previous.length >= HISTORY_LIMIT ? previous.slice(previous.length - HISTORY_LIMIT + 1) : previous.slice()
    next.push([snapshot.ts, value])
    history[tag] = next
  }
  return {
    ...state,
    lastTs: snapshot.ts,
    simClockH: typeof snapshot.simClockH === 'number' ? snapshot.simClockH : state.simClockH,
    values: { ...state.values, ...snapshot.values },
    history,
    snapshotCount: state.snapshotCount + 1,
  }
}

export function liveReducer(state: LiveState, action: LiveAction): LiveState {
  switch (action.type) {
    case 'connection':
      return state.connection === action.status ? state : { ...state, connection: action.status }
    case 'tags':
      return applySnapshot(state, action.snapshot)
    case 'event':
      return { ...state, events: mergeEvents(state.events, [action.event]) }
    case 'seedEvents':
      return { ...state, events: mergeEvents(state.events, action.events) }
    case 'reset':
      return initialLiveState
    default:
      return state
  }
}

export type LiveListener = () => void

export class LiveStore {
  private state: LiveState
  private readonly listeners = new Set<LiveListener>()

  constructor(initial: LiveState = initialLiveState) {
    this.state = initial
  }

  getState = (): LiveState => this.state

  dispatch = (action: LiveAction): void => {
    const next = liveReducer(this.state, action)
    if (next === this.state) return
    this.state = next
    for (const listener of this.listeners) listener()
  }

  subscribe = (listener: LiveListener): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}
