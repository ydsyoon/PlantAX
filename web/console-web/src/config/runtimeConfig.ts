export interface PlantaxLinks {
  grafana: string
  camunda: string
  ignition: string
  twin: string
  mobile: string
}

export interface PlantaxOidcConfig {
  authority: string
  clientId: string
}

export interface PlantaxConfig {
  apiBaseUrl: string
  wsUrl: string
  authEnabled: boolean
  oidc: PlantaxOidcConfig
  links: PlantaxLinks
}

declare global {
  interface Window {
    __PLANTAX_CONFIG__?: Partial<PlantaxConfig>
  }
}

export const defaultConfig: PlantaxConfig = {
  apiBaseUrl: '',
  wsUrl: '',
  authEnabled: false,
  oidc: { authority: 'http://localhost:8180/realms/plantax', clientId: 'plantax-web' },
  links: {
    grafana: 'http://localhost:3300',
    camunda: 'http://localhost:8090',
    ignition: 'http://localhost:8088',
    twin: 'http://localhost:3001',
    mobile: 'http://localhost:3002',
  },
}

export const isMockMode: boolean = import.meta.env.VITE_MOCK === '1'

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true'
  return fallback
}

export function resolveConfig(raw: Partial<PlantaxConfig> | undefined, mockMode: boolean): PlantaxConfig {
  const source = raw ?? {}
  const resolved: PlantaxConfig = {
    apiBaseUrl: trimTrailingSlash(source.apiBaseUrl ?? defaultConfig.apiBaseUrl),
    wsUrl: source.wsUrl ?? defaultConfig.wsUrl,
    authEnabled: toBoolean(source.authEnabled, defaultConfig.authEnabled),
    oidc: { ...defaultConfig.oidc, ...(source.oidc ?? {}) },
    links: { ...defaultConfig.links, ...(source.links ?? {}) },
  }
  if (mockMode) {
    return { ...resolved, apiBaseUrl: '', authEnabled: false }
  }
  return resolved
}

export function resolveWsUrl(config: PlantaxConfig, location: Pick<Location, 'protocol' | 'host'>): string {
  if (config.wsUrl) return config.wsUrl
  if (config.apiBaseUrl) {
    return `${config.apiBaseUrl.replace(/^http/, 'ws')}/ws`
  }
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${scheme}://${location.host}/ws`
}

let activeConfig: PlantaxConfig | null = null

export function getConfig(): PlantaxConfig {
  if (!activeConfig) {
    activeConfig = resolveConfig(typeof window === 'undefined' ? undefined : window.__PLANTAX_CONFIG__, isMockMode)
  }
  return activeConfig
}

export function setConfigForTesting(config: PlantaxConfig): void {
  activeConfig = config
}
