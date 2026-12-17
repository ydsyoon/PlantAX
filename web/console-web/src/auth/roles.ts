export const ALL_ROLES = ['OPERATOR', 'MAINTAINER', 'SAFETY_MANAGER', 'PERMIT_AUTHORITY', 'ADMIN'] as const

export type Role = (typeof ALL_ROLES)[number]

export type Capability =
  | 'permit.approve'
  | 'permit.reject'
  | 'permit.confirmRisk'
  | 'moc.approve'
  | 'workOrder.approve'
  | 'sim.control'
  | 'write'

export const CAPABILITY_ROLES: Record<Capability, readonly Role[]> = {
  'permit.approve': ['PERMIT_AUTHORITY', 'ADMIN'],
  'permit.reject': ['PERMIT_AUTHORITY', 'ADMIN'],
  'permit.confirmRisk': ['SAFETY_MANAGER', 'ADMIN'],
  'moc.approve': ['SAFETY_MANAGER', 'ADMIN'],
  'workOrder.approve': ['MAINTAINER', 'ADMIN'],
  'sim.control': ['OPERATOR', 'ADMIN'],
  write: ALL_ROLES,
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ALL_ROLES as readonly string[]).includes(value)
}

export function hasCapability(roles: readonly Role[], capability: Capability): boolean {
  const allowed = CAPABILITY_ROLES[capability]
  return roles.some((role) => allowed.includes(role))
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.')
  if (parts.length < 2) return null
  try {
    return JSON.parse(decodeBase64Url(parts[1])) as Record<string, unknown>
  } catch {
    return null
  }
}

export function extractRealmRoles(claims: Record<string, unknown> | null | undefined): Role[] {
  if (!claims) return []
  const realmAccess = claims['realm_access'] as { roles?: unknown } | undefined
  const fromRealm = Array.isArray(realmAccess?.roles) ? realmAccess.roles : []
  const fromRolesClaim = Array.isArray(claims['roles']) ? (claims['roles'] as unknown[]) : []
  return Array.from(new Set([...fromRealm, ...fromRolesClaim].filter(isRole)))
}

export function rolesFromAccessToken(token: string | null | undefined): Role[] {
  return token ? extractRealmRoles(decodeJwtPayload(token)) : []
}
