import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { getMockDb } from '../mocks/mockDb'
import { GasTestForm } from '../pages/permits/GasTestForm'
import { renderWithProviders } from '../test/renderWithProviders'

async function fillAndSubmit(h2s: string, lel: string, o2: string) {
  const user = userEvent.setup()
  for (const [label, value] of [
    ['H2S (ppm)', h2s],
    ['LEL (%)', lel],
    ['O2 (%)', o2],
  ]) {
    const input = screen.getByLabelText(label)
    await user.clear(input)
    await user.type(input, value)
  }
  await user.click(screen.getByRole('button', { name: '측정 결과 등록' }))
}

describe('GasTestForm', () => {
  it('shows every violation when the measurement fails', async () => {
    renderWithProviders(<GasTestForm permitNo="PTW-2026-0003" workType="COLD" defaultMeasuredBy="tester" />)
    await fillAndSubmit('15', '12', '18')
    const failure = await screen.findByTestId('gas-test-fail')
    expect(within(failure).getByText('가스측정 부적합 — 작업 불가')).toBeInTheDocument()
    const items = within(failure).getAllByRole('listitem').map((item) => item.textContent ?? '')
    expect(items).toHaveLength(3)
    expect(items.some((text) => text.includes('H2S'))).toBe(true)
    expect(items.some((text) => text.includes('LEL'))).toBe(true)
    expect(items.some((text) => text.includes('O2'))).toBe(true)
    expect(getMockDb().permits.find((permit) => permit.permitNo === 'PTW-2026-0003')?.status).toBe('GAS_TEST_PENDING')
  })

  it('confirms a passing measurement and advances the permit to LOTO', async () => {
    renderWithProviders(<GasTestForm permitNo="PTW-2026-0003" workType="COLD" defaultMeasuredBy="tester" />)
    await fillAndSubmit('0', '0', '20.9')
    expect(await screen.findByTestId('gas-test-pass')).toBeInTheDocument()
    expect(screen.queryByTestId('gas-test-fail')).not.toBeInTheDocument()
    expect(getMockDb().permits.find((permit) => permit.permitNo === 'PTW-2026-0003')?.status).toBe('LOTO_PENDING')
  })
})
