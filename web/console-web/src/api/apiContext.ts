import { createContext, useContext } from 'react'
import type { PlantaxApi } from './plantaxApi'

export const ApiContext = createContext<PlantaxApi | null>(null)

export function useApi(): PlantaxApi {
  const api = useContext(ApiContext)
  if (!api) throw new Error('useApi must be used inside ApiProvider')
  return api
}
