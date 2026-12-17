import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { UserManager, WebStorageStateStore, type User } from 'oidc-client-ts'
import type { PlantaxConfig } from '../config/runtimeConfig'
import { AuthContext, type AuthContextValue } from './authContext'
import { isRole, rolesFromAccessToken, type Role } from './roles'

export const CALLBACK_PATH = '/auth/callback'
const DEV_ROLES_KEY = 'plantax.devRoles'

interface ReturnState {
  returnTo?: string
}

let pendingCallback: Promise<User> | null = null

function completeSignInOnce(manager: UserManager): Promise<User> {
  pendingCallback ??= manager.signinRedirectCallback()
  return pendingCallback
}

function readDevRoles(): Role[] {
  try {
    const stored = JSON.parse(localStorage.getItem(DEV_ROLES_KEY) ?? 'null') as unknown
    if (Array.isArray(stored)) {
      const roles = stored.filter(isRole)
      if (roles.length > 0) return roles
    }
  } catch {
    return ['ADMIN']
  }
  return ['ADMIN']
}

function createUserManager(config: PlantaxConfig): UserManager {
  const origin = window.location.origin
  return new UserManager({
    authority: config.oidc.authority,
    client_id: config.oidc.clientId,
    redirect_uri: `${origin}${CALLBACK_PATH}`,
    post_logout_redirect_uri: `${origin}/`,
    response_type: 'code',
    scope: 'openid profile',
    automaticSilentRenew: true,
    userStore: new WebStorageStateStore({ store: window.sessionStorage }),
  })
}

interface AnonymousAuthProviderProps {
  children: ReactNode
  initialRoles?: Role[]
}

export function AnonymousAuthProvider({ children, initialRoles }: AnonymousAuthProviderProps) {
  const [roles, setRoles] = useState<Role[]>(() => initialRoles ?? readDevRoles())

  const setDevRoles = useCallback((next: Role[]) => {
    const valid = next.filter(isRole)
    setRoles(valid)
    try {
      localStorage.setItem(DEV_ROLES_KEY, JSON.stringify(valid))
    } catch {
      return
    }
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      mode: 'anonymous',
      status: 'ready',
      userName: 'dev',
      roles,
      error: null,
      getAccessToken: async () => null,
      login: () => undefined,
      logout: () => undefined,
      setDevRoles,
    }),
    [roles, setDevRoles],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}

interface OidcAuthProviderProps {
  config: PlantaxConfig
  children: ReactNode
}

function OidcAuthProvider({ config, children }: OidcAuthProviderProps) {
  const manager = useMemo(() => createUserManager(config), [config])
  const userRef = useRef<User | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [status, setStatus] = useState<AuthContextValue['status']>('loading')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const applyUser = (next: User | null) => {
      userRef.current = next
      if (!cancelled) setUser(next)
    }
    const unsubscribeLoaded = manager.events.addUserLoaded((loaded) => applyUser(loaded))
    const unsubscribeUnloaded = manager.events.addUserUnloaded(() => applyUser(null))
    const unsubscribeExpired = manager.events.addAccessTokenExpired(() => {
      manager.signinSilent().catch(() => manager.signinRedirect({ state: { returnTo: window.location.pathname } }))
    })

    async function bootstrap() {
      try {
        if (window.location.pathname === CALLBACK_PATH) {
          const signedIn = await completeSignInOnce(manager)
          const returnTo = (signedIn.state as ReturnState | undefined)?.returnTo ?? '/'
          window.history.replaceState(null, '', returnTo)
          applyUser(signedIn)
          if (!cancelled) setStatus('ready')
          return
        }
        const existing = await manager.getUser()
        if (existing && !existing.expired) {
          applyUser(existing)
          if (!cancelled) setStatus('ready')
          return
        }
        await manager.signinRedirect({ state: { returnTo: `${window.location.pathname}${window.location.search}` } satisfies ReturnState })
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause))
          setStatus('error')
        }
      }
    }
    void bootstrap()

    return () => {
      cancelled = true
      unsubscribeLoaded()
      unsubscribeUnloaded()
      unsubscribeExpired()
    }
  }, [manager])

  const getAccessToken = useCallback(async () => {
    const current = userRef.current
    if (current && !current.expired) return current.access_token
    try {
      const renewed = await manager.signinSilent()
      userRef.current = renewed
      return renewed?.access_token ?? null
    } catch {
      return current?.access_token ?? null
    }
  }, [manager])

  const value = useMemo<AuthContextValue>(() => {
    const profile = user?.profile
    const userName = (profile?.preferred_username as string | undefined) ?? profile?.name ?? profile?.sub ?? ''
    return {
      mode: 'oidc',
      status,
      userName,
      roles: rolesFromAccessToken(user?.access_token),
      error,
      getAccessToken,
      login: () => void manager.signinRedirect({ state: { returnTo: window.location.pathname } }),
      logout: () => void manager.signoutRedirect(),
      setDevRoles: () => undefined,
    }
  }, [user, status, error, getAccessToken, manager])

  return <AuthContext value={value}>{children}</AuthContext>
}

interface AuthProviderProps {
  config: PlantaxConfig
  children: ReactNode
}

export function AuthProvider({ config, children }: AuthProviderProps) {
  if (config.authEnabled) {
    return <OidcAuthProvider config={config}>{children}</OidcAuthProvider>
  }
  return <AnonymousAuthProvider>{children}</AnonymousAuthProvider>
}
