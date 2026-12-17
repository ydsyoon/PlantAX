import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/theme.css'
import { AppProviders } from './app/AppProviders'
import { AppRouter } from './app/AppRouter'
import { getConfig, resolveWsUrl } from './config/runtimeConfig'
import { initI18n } from './i18n'

async function bootstrap() {
  const config = getConfig()
  if (import.meta.env.VITE_MOCK === '1') {
    const { startMockWorker } = await import('./mocks/browser')
    await startMockWorker(resolveWsUrl(config, window.location))
  }
  initI18n()
  const container = document.getElementById('root')
  if (!container) throw new Error('Root container missing')
  createRoot(container).render(
    <StrictMode>
      <AppProviders config={config}>
        <AppRouter />
      </AppProviders>
    </StrictMode>,
  )
}

void bootstrap()
