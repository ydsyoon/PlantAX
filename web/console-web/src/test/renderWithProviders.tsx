import type { ReactElement, ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { ApiContext } from '../api/apiContext'
import { createHttpClient } from '../api/http'
import { createPlantaxApi } from '../api/plantaxApi'
import { AnonymousAuthProvider } from '../auth/AuthProvider'
import type { Role } from '../auth/roles'
import { LiveStoreContext } from '../live/liveContext'
import { LiveStore } from '../live/liveStore'

export const TEST_API_BASE = 'http://localhost:8080'

interface Options {
  roles?: Role[]
  route?: string
  path?: string
  store?: LiveStore
}

export function renderWithProviders(ui: ReactElement, { roles = ['ADMIN'], route = '/', path, store = new LiveStore() }: Options = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchInterval: false }, mutations: { retry: false } } })
  const api = createPlantaxApi(createHttpClient({ baseUrl: TEST_API_BASE, getAccessToken: () => null }))
  const wrap = (children: ReactNode) => (
    <AnonymousAuthProvider initialRoles={roles}>
      <QueryClientProvider client={queryClient}>
        <ApiContext value={api}>
          <LiveStoreContext value={store}>
            <MemoryRouter initialEntries={[route]}>
              {path ? (
                <Routes>
                  <Route path={path} element={children} />
                </Routes>
              ) : (
                children
              )}
            </MemoryRouter>
          </LiveStoreContext>
        </ApiContext>
      </QueryClientProvider>
    </AnonymousAuthProvider>
  )
  return { ...render(wrap(ui)), queryClient, api, store }
}
