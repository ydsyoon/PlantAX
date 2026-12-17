import { useMemo, type ReactNode } from 'react'
import { useAuth } from '../auth/authContext'
import { ApiContext } from './apiContext'
import { createHttpClient } from './http'
import { createPlantaxApi } from './plantaxApi'

interface ApiProviderProps {
  baseUrl: string
  children: ReactNode
}

export function ApiProvider({ baseUrl, children }: ApiProviderProps) {
  const { getAccessToken } = useAuth()
  const api = useMemo(() => createPlantaxApi(createHttpClient({ baseUrl, getAccessToken })), [baseUrl, getAccessToken])
  return <ApiContext value={api}>{children}</ApiContext>
}
