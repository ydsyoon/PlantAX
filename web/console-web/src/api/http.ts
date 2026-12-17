import type { ApiErrorBody } from './types'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: Record<string, unknown> | undefined

  constructor(status: number, body: ApiErrorBody) {
    super(body.message || body.code)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.details = body.details
  }
}

export type AccessTokenProvider = () => Promise<string | null> | string | null

export type QueryValue = string | number | boolean | null | undefined
export type QueryParams = Record<string, QueryValue | QueryValue[]>

export interface HttpClientOptions {
  baseUrl: string
  getAccessToken: AccessTokenProvider
  fetchImpl?: typeof fetch
}

export interface HttpClient {
  readonly baseUrl: string
  url(path: string, query?: QueryParams): string
  get<T>(path: string, query?: QueryParams, signal?: AbortSignal): Promise<T>
  post<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T>
  postStream(path: string, body: unknown, signal?: AbortSignal): Promise<Response>
  getBlob(pathOrUrl: string, signal?: AbortSignal): Promise<Blob>
}

export function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const search = new URLSearchParams()
  if (query) {
    for (const [key, raw] of Object.entries(query)) {
      const values = Array.isArray(raw) ? raw : [raw]
      const present = values.filter((value) => value !== undefined && value !== null && value !== '')
      if (present.length === 0) continue
      search.set(key, present.map(String).join(','))
    }
  }
  const queryString = search.toString()
  return `${baseUrl}${path}${queryString ? `?${queryString}` : ''}`
}

async function parseError(response: Response): Promise<ApiError> {
  let body: ApiErrorBody = { code: `HTTP_${response.status}`, message: response.statusText || `HTTP ${response.status}` }
  const text = await response.text().catch(() => '')
  if (text) {
    try {
      const parsed = JSON.parse(text) as Partial<ApiErrorBody>
      body = {
        code: typeof parsed.code === 'string' ? parsed.code : body.code,
        message: typeof parsed.message === 'string' ? parsed.message : body.message,
        details: parsed.details,
      }
    } catch {
      body = { ...body, message: text.slice(0, 300) }
    }
  }
  return new ApiError(response.status, body)
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const fetchImpl = options.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init))

  async function headersFor(hasBody: boolean, accept: string): Promise<Headers> {
    const headers = new Headers({ Accept: accept })
    if (hasBody) headers.set('Content-Type', 'application/json')
    const token = await options.getAccessToken()
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return headers
  }

  async function send(method: string, url: string, body: unknown, signal: AbortSignal | undefined, accept: string): Promise<Response> {
    const hasBody = body !== undefined
    const response = await fetchImpl(url, {
      method,
      headers: await headersFor(hasBody, accept),
      body: hasBody ? JSON.stringify(body) : undefined,
      signal,
    })
    if (!response.ok) throw await parseError(response)
    return response
  }

  async function readJson<T>(response: Response): Promise<T> {
    if (response.status === 204) return undefined as T
    const text = await response.text()
    return (text ? JSON.parse(text) : undefined) as T
  }

  return {
    baseUrl: options.baseUrl,
    url: (path, query) => buildUrl(options.baseUrl, path, query),
    async get<T>(path: string, query?: QueryParams, signal?: AbortSignal) {
      return readJson<T>(await send('GET', buildUrl(options.baseUrl, path, query), undefined, signal, 'application/json'))
    },
    async post<T>(path: string, body?: unknown, signal?: AbortSignal) {
      return readJson<T>(await send('POST', buildUrl(options.baseUrl, path), body ?? undefined, signal, 'application/json'))
    },
    postStream(path, body, signal) {
      return send('POST', buildUrl(options.baseUrl, path), body, signal, 'text/event-stream')
    },
    async getBlob(pathOrUrl, signal) {
      const url = /^https?:/.test(pathOrUrl) ? pathOrUrl : buildUrl(options.baseUrl, pathOrUrl)
      const response = await send('GET', url, undefined, signal, 'image/*,*/*')
      return response.blob()
    },
  }
}
