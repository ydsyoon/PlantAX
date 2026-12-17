import { describe, expect, it } from 'vitest'
import { hasCapability, rolesFromAccessToken } from '../auth/roles'

function fakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${encode({ alg: 'none' })}.${encode(payload)}.signature`
}

describe('roles', () => {
  it('extracts known realm roles from a Keycloak access token', () => {
    const token = fakeJwt({ realm_access: { roles: ['PERMIT_AUTHORITY', 'offline_access', 'uma_authorization'] } })
    expect(rolesFromAccessToken(token)).toEqual(['PERMIT_AUTHORITY'])
  })

  it('returns no roles for malformed tokens', () => {
    expect(rolesFromAccessToken('not-a-jwt')).toEqual([])
    expect(rolesFromAccessToken(null)).toEqual([])
  })

  it('maps capabilities to the role matrix of the interface spec', () => {
    expect(hasCapability(['PERMIT_AUTHORITY'], 'permit.approve')).toBe(true)
    expect(hasCapability(['SAFETY_MANAGER'], 'permit.approve')).toBe(false)
    expect(hasCapability(['SAFETY_MANAGER'], 'permit.confirmRisk')).toBe(true)
    expect(hasCapability(['SAFETY_MANAGER'], 'moc.approve')).toBe(true)
    expect(hasCapability(['MAINTAINER'], 'workOrder.approve')).toBe(true)
    expect(hasCapability(['OPERATOR'], 'workOrder.approve')).toBe(false)
    expect(hasCapability(['OPERATOR'], 'sim.control')).toBe(true)
    expect(hasCapability(['MAINTAINER'], 'sim.control')).toBe(false)
    expect(hasCapability(['ADMIN'], 'permit.approve')).toBe(true)
  })
})
