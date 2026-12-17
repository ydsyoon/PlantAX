import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { Permit } from '../api/types'
import { getMockDb } from '../mocks/mockDb'
import { PermitActions } from '../pages/permits/PermitActions'
import SimulatorPage from '../pages/simulator/SimulatorPage'
import { renderWithProviders } from '../test/renderWithProviders'

function permit(permitNo: string): Permit {
  const found = getMockDb().permits.find((candidate) => candidate.permitNo === permitNo)
  if (!found) throw new Error(`missing fixture ${permitNo}`)
  return structuredClone(found)
}

describe('role gating', () => {
  it('hides approve and reject from an operator and explains why', () => {
    renderWithProviders(<PermitActions permit={permit('PTW-2026-0001')} />, { roles: ['OPERATOR'] })
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '반려' })).not.toBeInTheDocument()
    expect(screen.getByTestId('role-hint')).toHaveTextContent('승인')
  })

  it('lets a permit authority approve and surfaces the 409 SIMOPS conflict', async () => {
    renderWithProviders(<PermitActions permit={permit('PTW-2026-0001')} />, { roles: ['PERMIT_AUTHORITY'] })
    await userEvent.setup().click(screen.getByRole('button', { name: '승인' }))
    const error = await screen.findByTestId('permit-action-error')
    expect(error).toHaveTextContent('SIMOPS_CONFLICT')
    expect(error).toHaveTextContent('PTW-2026-0002')
  })

  it('does not offer risk confirmation to a permit authority', () => {
    renderWithProviders(<PermitActions permit={permit('PTW-2026-0005')} />, { roles: ['PERMIT_AUTHORITY'] })
    expect(screen.queryByRole('button', { name: /위험성평가 확정/ })).not.toBeInTheDocument()
  })

  it('disables simulator controls for roles without sim.control', async () => {
    renderWithProviders(<SimulatorPage />, { roles: ['MAINTAINER'] })
    expect(await screen.findByTestId('sim-role-hint')).toBeInTheDocument()
  })

  it('enables simulator controls for an operator', async () => {
    renderWithProviders(<SimulatorPage />, { roles: ['OPERATOR'] })
    await screen.findAllByRole('button')
    expect(screen.queryByTestId('sim-role-hint')).not.toBeInTheDocument()
  })
})
