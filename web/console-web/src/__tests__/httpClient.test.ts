import { describe, expect, it, vi } from 'vitest'
import { ApiError, buildUrl, createHttpClient } from '../api/http'
import { createPlantaxApi } from '../api/plantaxApi'
import { TEST_API_BASE } from '../test/renderWithProviders'

describe('buildUrl', () => {
  it('joins array values with commas and skips empty values', () => {
    const url = buildUrl('http://gw:8080', '/api/historian/series', { tags: ['A.B', 'C.D'], from: 1, bucket: undefined, empty: '' })
    expect(url).toBe('http://gw:8080/api/historian/series?tags=A.B%2CC.D&from=1')
  })

  it('works with an empty base url for same-origin proxying', () => {
    expect(buildUrl('', '/api/she/permits', { status: 'APPROVED' })).toBe('/api/she/permits?status=APPROVED')
  })
})

describe('createHttpClient', () => {
  it('sends the bearer token and JSON body', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    const client = createHttpClient({ baseUrl: 'http://gw', getAccessToken: async () => 'token-123', fetchImpl })
    await client.post('/api/x', { a: 1 })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    const headers = new Headers(init.headers)
    expect(url).toBe('http://gw/api/x')
    expect(init.method).toBe('POST')
    expect(headers.get('Authorization')).toBe('Bearer token-123')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(init.body).toBe('{"a":1}')
  })

  it('omits the authorization header in anonymous mode', async () => {
    const fetchImpl = vi.fn(async () => new Response('[]', { status: 200 }))
    const client = createHttpClient({ baseUrl: '', getAccessToken: () => null, fetchImpl })
    await client.get('/api/y')
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(new Headers(init.headers).has('Authorization')).toBe(false)
  })

  it('maps the error envelope to ApiError', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ code: 'SIMOPS_CONFLICT', message: 'overlap', details: { conflicts: [] } }), { status: 409 }))
    const client = createHttpClient({ baseUrl: '', getAccessToken: () => null, fetchImpl })
    const failure = await client.post('/api/z', {}).catch((caught: unknown) => caught)
    expect(failure).toBeInstanceOf(ApiError)
    expect((failure as ApiError).status).toBe(409)
    expect((failure as ApiError).code).toBe('SIMOPS_CONFLICT')
  })

  it('falls back to HTTP_<status> when the body is not an error envelope', async () => {
    const fetchImpl = vi.fn(async () => new Response('gateway down', { status: 502 }))
    const client = createHttpClient({ baseUrl: '', getAccessToken: () => null, fetchImpl })
    const failure = (await client.get('/api/z').catch((caught: unknown) => caught)) as ApiError
    expect(failure.code).toBe('HTTP_502')
  })
})

describe('PlantaxApi against mock handlers', () => {
  const api = createPlantaxApi(createHttpClient({ baseUrl: TEST_API_BASE, getAccessToken: () => null }))

  it('rejects approval of a permit with a SIMOPS conflict', async () => {
    const failure = (await api.she.approve('PTW-2026-0001').catch((caught: unknown) => caught)) as ApiError
    expect(failure.status).toBe(409)
    expect(failure.code).toBe('SIMOPS_CONFLICT')
    expect(failure.details?.['conflicts']).toEqual(expect.arrayContaining([expect.objectContaining({ permitNo: 'PTW-2026-0002' })]))
  })

  it('streams RAG tokens with sources first', async () => {
    const order: string[] = []
    let answer = ''
    await api.ai.askStream(
      'H2S 경보 기준',
      {
        onSources: () => order.push('sources'),
        onToken: (token) => {
          if (order[order.length - 1] !== 'token') order.push('token')
          answer += token
        },
        onDone: () => order.push('done'),
      },
      undefined,
      3,
    )
    expect(order).toEqual(['sources', 'token', 'done'])
    expect(answer).toContain('[1]')
  })
})
