import { createContext, useContext, useSyncExternalStore } from 'react'
import type { LiveState, LiveStore } from './liveStore'

export const LiveStoreContext = createContext<LiveStore | null>(null)

export function useLiveStore(): LiveStore {
  const store = useContext(LiveStoreContext)
  if (!store) throw new Error('useLiveStore must be used inside LiveProvider')
  return store
}

export function useLive<T>(selector: (state: LiveState) => T): T {
  const store = useLiveStore()
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(store.getState()),
  )
}

const EMPTY_HISTORY: Array<[number, number]> = []

export function useTagValue(tag: string): number | undefined {
  return useLive((state) => state.values[tag])
}

export function useTagHistory(tag: string): Array<[number, number]> {
  return useLive((state) => state.history[tag] ?? EMPTY_HISTORY)
}
