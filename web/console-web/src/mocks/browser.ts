import { defineNetwork, InterceptorSource } from 'msw/experimental'
import { FetchInterceptor } from '@mswjs/interceptors/fetch'
import { WebSocketInterceptor } from '@mswjs/interceptors/WebSocket'
import { XMLHttpRequestInterceptor } from '@mswjs/interceptors/XMLHttpRequest'
import { createHandlers } from './handlers'
import { getMockDb } from './mockDb'
import { createStompMockHandler } from './stompMock'

export async function startMockWorker(wsUrl: string): Promise<void> {
  const network = defineNetwork({
    sources: [
      new InterceptorSource({
        interceptors: [new FetchInterceptor(), new XMLHttpRequestInterceptor(), new WebSocketInterceptor()] as ConstructorParameters<typeof InterceptorSource>[0]['interceptors'],
      }),
    ],
    handlers: [...createHandlers(), createStompMockHandler(wsUrl, getMockDb)],
    onUnhandledFrame: 'bypass',
  })
  await network.enable()
}
