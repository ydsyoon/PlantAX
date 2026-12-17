import { createContext, useContext } from 'react'
import { hasCapability, type Capability, type Role } from './roles'

export type AuthMode = 'oidc' | 'anonymous'
export type AuthStatus = 'loading' | 'ready' | 'error'

export interface AuthContextValue {
  mode: AuthMode
  status: AuthStatus
  userName: string
  roles: Role[]
  error: string | null
  getAccessToken: () => Promise<string | null>
  login: () => void
  logout: () => void
  setDevRoles: (roles: Role[]) => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

export function useCan(capability: Capability): boolean {
  return hasCapability(useAuth().roles, capability)
}
