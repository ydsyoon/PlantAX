import { describe, expect, it } from 'vitest'
import { parseSseBlock, readServerSentEvents } from '../api/sse'

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
      controller.close()
    },
  })
}

describe('server-sent events', () => {
  it('parses a block with event name and multi-line data', () => {
    expect(parseSseBlock('event: token\ndata: hello\ndata: world')).toEqual({ event: 'token', data: 'hello\nworld' })
  })

  it('ignores comment-only blocks', () => {
    expect(parseSseBlock(': keep-alive')).toBeNull()
  })

  it('reassembles events split across network chunks', async () => {
    const events = []
    for await (const event of readServerSentEvents(streamOf(['event: sources\ndata: [', ']\n\nevent: tok', 'en\ndata: 안녕\r\n\r\nevent: done\ndata: \n\n']))) events.push(event)
    expect(events).toEqual([
      { event: 'sources', data: '[]' },
      { event: 'token', data: '안녕' },
      { event: 'done', data: '' },
    ])
  })
})
