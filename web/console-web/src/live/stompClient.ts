import { Client, type IMessage } from '@stomp/stompjs'
import type { LiveEventEnvelope, TagSnapshot } from '../api/types'
import type { LiveStore } from './liveStore'

export const TAGS_TOPIC = '/topic/tags'
export const EVENTS_TOPIC = '/topic/events'

export interface LiveConnectionOptions {
  url: string
  store: LiveStore
  getAccessToken: () => Promise<string | null>
  reconnectDelayMs?: number
}

function parseJson<T>(message: IMessage): T | null {
  try {
    return JSON.parse(message.body) as T
  } catch {
    return null
  }
}

export function connectLive(options: LiveConnectionOptions): () => Promise<void> {
  const { store } = options
  const client = new Client({
    brokerURL: options.url,
    reconnectDelay: options.reconnectDelayMs ?? 3000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    connectionTimeout: 8000,
    beforeConnect: async (stompClient) => {
      store.dispatch({ type: 'connection', status: 'connecting' })
      const token = await options.getAccessToken()
      stompClient.connectHeaders = token ? { Authorization: `Bearer ${token}` } : {}
    },
    onConnect: () => {
      store.dispatch({ type: 'connection', status: 'open' })
      client.subscribe(TAGS_TOPIC, (message) => {
        const snapshot = parseJson<TagSnapshot>(message)
        if (snapshot) store.dispatch({ type: 'tags', snapshot })
      })
      client.subscribe(EVENTS_TOPIC, (message) => {
        const event = parseJson<LiveEventEnvelope>(message)
        if (event) store.dispatch({ type: 'event', event })
      })
    },
    onStompError: () => store.dispatch({ type: 'connection', status: 'error' }),
    onWebSocketError: () => store.dispatch({ type: 'connection', status: 'error' }),
    onWebSocketClose: () => {
      if (store.getState().connection !== 'error') store.dispatch({ type: 'connection', status: 'closed' })
    },
  })
  client.activate()
  return () => client.deactivate()
}
