import { describe, expect, it, vi } from 'vitest'
import type { LiveEventEnvelope } from '../api/types'
import { EVENT_LIMIT, HISTORY_LIMIT, initialLiveState, liveReducer, LiveStore } from '../live/liveStore'

const snapshot = (ts: number, value: number) => ({ ts, simClockH: ts / 1000, values: { 'P-101.VIB': value } })
const anomaly = (ts: number): LiveEventEnvelope => ({ kind: 'ANOMALY', ts, payload: { eventId: `AN-${ts}`, equipmentId: 'P-101', severity: 'WARNING' } })

describe('liveReducer', () => {
  it('stores latest values and appends history', () => {
    let state = liveReducer(initialLiveState, { type: 'tags', snapshot: snapshot(1000, 2.1) })
    state = liveReducer(state, { type: 'tags', snapshot: snapshot(2000, 2.3) })
    expect(state.values['P-101.VIB']).toBe(2.3)
    expect(state.history['P-101.VIB']).toEqual([
      [1000, 2.1],
      [2000, 2.3],
    ])
    expect(state.lastTs).toBe(2000)
    expect(state.simClockH).toBe(2)
  })

  it('ignores stale snapshots after reconnect', () => {
    const state = liveReducer(liveReducer(initialLiveState, { type: 'tags', snapshot: snapshot(5000, 3) }), { type: 'tags', snapshot: snapshot(4000, 1) })
    expect(state.values['P-101.VIB']).toBe(3)
    expect(state.history['P-101.VIB']).toHaveLength(1)
  })

  it('caps history length', () => {
    let state = initialLiveState
    for (let index = 0; index < HISTORY_LIMIT + 25; index += 1) state = liveReducer(state, { type: 'tags', snapshot: snapshot(index * 1000 + 1, index) })
    expect(state.history['P-101.VIB']).toHaveLength(HISTORY_LIMIT)
    expect(state.history['P-101.VIB'][0][1]).toBe(25)
  })

  it('prepends events newest first, dedupes and caps', () => {
    let state = liveReducer(initialLiveState, { type: 'event', event: anomaly(1) })
    state = liveReducer(state, { type: 'event', event: anomaly(2) })
    state = liveReducer(state, { type: 'event', event: anomaly(2) })
    expect(state.events.map((event) => event.ts)).toEqual([2, 1])
    for (let index = 3; index < EVENT_LIMIT + 10; index += 1) state = liveReducer(state, { type: 'event', event: anomaly(index) })
    expect(state.events).toHaveLength(EVENT_LIMIT)
  })

  it('tracks connection status and resets', () => {
    const connected = liveReducer(initialLiveState, { type: 'connection', status: 'open' })
    expect(connected.connection).toBe('open')
    expect(liveReducer(connected, { type: 'reset' })).toEqual(initialLiveState)
  })
})

describe('LiveStore', () => {
  it('notifies subscribers on dispatch and supports unsubscribe', () => {
    const store = new LiveStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.dispatch({ type: 'connection', status: 'connecting' })
    unsubscribe()
    store.dispatch({ type: 'connection', status: 'open' })
    expect(listener).toHaveBeenCalledTimes(1)
    expect(store.getState().connection).toBe('open')
  })
})
