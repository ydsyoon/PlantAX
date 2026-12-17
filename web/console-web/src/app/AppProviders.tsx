import { useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ApiProvider } from '../api/ApiProvider'
import { AuthProvider } from '../auth/AuthProvider'
import { useAuth } from '../auth/authContext'
import { resolveWsUrl, type PlantaxConfig } from '../config/runtimeConfig'
import { ThemeProvider } from '../lib/ThemeProvider'
import { LiveProvider } from '../live/LiveProvider'

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 10_000 },
      mutations: { retry: 0 },
    },
  })
}

function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const { t } = useTranslation()
  if (auth.status === 'loading') {
    return (
      <div className="state-box" style={{ minHeight: '100vh' }} role="status">
        <div className="spinner" aria-hidden="true" />
        <span>{t('auth.signingIn')}</span>
      </div>
    )
  }
  if (auth.status === 'error') {
    return (
      <div className="state-box error" style={{ minHeight: '100vh' }} role="alert">
        <strong>{t('auth.failed')}</strong>
        <span className="small">{auth.error}</span>
        <button type="button" className="btn btn-primary" onClick={auth.login}>
          {t('auth.retryLogin')}
        </button>
      </div>
    )
  }
  return <>{children}</>
}

interface AppProvidersProps {
  config: PlantaxConfig
  children: ReactNode
  liveEnabled?: boolean
}

export function AppProviders({ config, children, liveEnabled = true }: AppProvidersProps) {
  const [queryClient] = useState(createQueryClient)
  const wsUrl = resolveWsUrl(config, window.location)
  return (
    <ThemeProvider>
      <AuthProvider config={config}>
        <AuthGate>
          <QueryClientProvider client={queryClient}>
            <ApiProvider baseUrl={config.apiBaseUrl}>
              <LiveProvider wsUrl={wsUrl} enabled={liveEnabled}>
                {children}
              </LiveProvider>
            </ApiProvider>
          </QueryClientProvider>
        </AuthGate>
      </AuthProvider>
    </ThemeProvider>
  )
}
