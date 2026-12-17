import { ws } from 'msw'
import type { LiveEventEnvelope } from '../api/types'
import type { MockDb } from './mockDb'

interface StompFrame {
  command: string
  headers: Record<string, string>
  body: string
}

export function parseStompFrames(raw: string): StompFrame[] {
  return raw
    .split('\0')
    .map((chunk) => chunk.replace(/^[\r\n]+/, ''))
    .filter((chunk) => chunk.length > 0)
    .map((chunk) => {
      const separator = chunk.indexOf('\n\n')
      const head = separator === -1 ? chunk : chunk.slice(0, separator)
      const body = separator === -1 ? '' : chunk.slice(separator + 2)
      const [command, ...headerLines] = head.split(/\r?\n/)
      const headers: Record<string, string> = {}
      for (const line of headerLines) {
        const index = line.indexOf(':')
        if (index > 0) headers[line.slice(0, index)] = line.slice(index + 1)
      }
      return { command: command.trim(), headers, body }
    })
}

export function serializeStompFrame(command: string, headers: Record<string, string>, body = ''): string {
  const headerText = Object.entries(headers)
    .map(([key, value]) => `${key}:${value}`)
    .join('\n')
  return `${command}\n${headerText}\n\n${body}\0`
}

export function createStompMockHandler(wsUrl: string, db: () => MockDb) {
  const link = ws.link(wsUrl)
  return link.addEventListener('connection', ({ client }) => {
    const subscriptions = new Map<string, string>()
    let messageSeq = 0
    let connected = false

    const sendTo = (destination: string, payload: unknown) => {
      for (const [id, subscribed] of subscriptions) {
        if (subscribed !== destination) continue
        messageSeq += 1
        client.send(
          serializeStompFrame(
            'MESSAGE',
            { destination, subscription: id, 'message-id': String(messageSeq), 'content-type': 'application/json' },
            JSON.stringify(payload),
          ),
        )
      }
    }

    const unsubscribeEvents = db().subscribe((event: LiveEventEnvelope) => {
      if (connected) sendTo('/topic/events', event)
    })

    const timer = setInterval(() => {
      if (!connected) return
      const mock = db()
      const now = Date.now()
      const snapshot = mock.plant.snapshot(now)
      sendTo('/topic/tags', { ts: snapshot.ts, simClockH: snapshot.simClockH, values: snapshot.values })
      mock.tick(now)
    }, 1000)

    client.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data as ArrayBuffer)
      for (const frame of parseStompFrames(raw)) {
        switch (frame.command) {
          case 'CONNECT':
          case 'STOMP':
            connected = true
            client.send(serializeStompFrame('CONNECTED', { version: '1.2', 'heart-beat': '0,0', server: 'plantax-mock/1.0' }))
            break
          case 'SUBSCRIBE':
            subscriptions.set(frame.headers['id'] ?? String(subscriptions.size), frame.headers['destination'] ?? '')
            break
          case 'UNSUBSCRIBE':
            subscriptions.delete(frame.headers['id'] ?? '')
            break
          case 'DISCONNECT':
            if (frame.headers['receipt']) client.send(serializeStompFrame('RECEIPT', { 'receipt-id': frame.headers['receipt'] }))
            connected = false
            break
          default:
            break
        }
      }
    })

    client.addEventListener('close', () => {
      clearInterval(timer)
      unsubscribeEvents()
    })
  })
}
