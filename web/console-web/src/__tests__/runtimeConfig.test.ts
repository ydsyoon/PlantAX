import { describe, expect, it } from 'vitest'
import { defaultConfig, resolveConfig, resolveWsUrl } from '../config/runtimeConfig'

describe('runtime config', () => {
  it('parses string flags rendered by the container entrypoint', () => {
    const config = resolveConfig({ ...defaultConfig, authEnabled: 'false' as unknown as boolean, apiBaseUrl: 'http://gw:8080' }, false)
    expect(config.authEnabled).toBe(false)
    expect(config.apiBaseUrl).toBe('http://gw:8080')
  })

  it('forces anonymous same-origin access in mock mode', () => {
    const config = resolveConfig({ ...defaultConfig, authEnabled: true, apiBaseUrl: 'http://gw:8080' }, true)
    expect(config.authEnabled).toBe(false)
    expect(config.apiBaseUrl).toBe('')
  })

  it('derives the websocket url from explicit config, api base url or page location', () => {
    const location = { protocol: 'https:', host: 'console.plantax.test' }
    expect(resolveWsUrl({ ...defaultConfig, wsUrl: 'ws://gw:8080/ws' }, location)).toBe('ws://gw:8080/ws')
    expect(resolveWsUrl({ ...defaultConfig, wsUrl: '', apiBaseUrl: 'http://gw:8080' }, location)).toBe('ws://gw:8080/ws')
    expect(resolveWsUrl({ ...defaultConfig, wsUrl: '', apiBaseUrl: '' }, location)).toBe('wss://console.plantax.test/ws')
  })
})
