import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import AssetHealthPage from '../pages/assets/AssetHealthPage'
import { renderWithProviders } from '../test/renderWithProviders'

describe('asset health deep link', () => {
  it('selects the equipment named in the query string', async () => {
    renderWithProviders(<AssetHealthPage />, { route: '/assets?equipment=H-101' })
    const row = (await screen.findByRole('cell', { name: 'H-101' })).closest('tr')
    expect(row).toHaveClass('selected')
  })

  it('falls back to P-101 without a query string', async () => {
    renderWithProviders(<AssetHealthPage />, { route: '/assets' })
    const row = (await screen.findByRole('cell', { name: 'P-101' })).closest('tr')
    expect(row).toHaveClass('selected')
  })
})
