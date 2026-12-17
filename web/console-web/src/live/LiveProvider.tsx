import { useEffect, useState, type ReactNode } from 'react'
import { useApi } from '../api/apiContext'
import { useAuth } from '../auth/authContext'
import { LiveStoreContext } from './liveContext'
import { LiveStore } from './liveStore'
import { connectLive } from './stompClient'

interface LiveProviderProps {
  wsUrl: string
  enabled?: boolean
  store?: LiveStore
  children: ReactNode
}

export function LiveProvider({ wsUrl, enabled = true, store: providedStore, children }: LiveProviderProps) {
  const [store] = useState(() => providedStore ?? new LiveStore())
  const api = useApi()
  const { getAccessToken } = useAuth()

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    api.historian
      .latest()
      .then((snapshot) => {
        if (!cancelled && snapshot) store.dispatch({ type: 'tags', snapshot })
      })
      .catch(() => undefined)
    api.historian
      .events(100)
      .then((events) => {
        if (!cancelled && Array.isArray(events)) store.dispatch({ type: 'seedEvents', events })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [api, store, enabled])

  useEffect(() => {
    if (!enabled || !wsUrl) return
    const disconnect = connectLive({ url: wsUrl, store, getAccessToken })
    return () => {
      void disconnect()
    }
  }, [wsUrl, store, getAccessToken, enabled])

  return <LiveStoreContext value={store}>{children}</LiveStoreContext>
}
