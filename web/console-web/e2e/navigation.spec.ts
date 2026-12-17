import { expect, test } from '@playwright/test'

const SCREENS = [
  { path: '/', heading: '플랜트 종합 현황', probe: '금일 원유 처리량' },
  { path: '/pid', heading: '공정 P&ID', probe: 'P-101' },
  { path: '/twin', heading: '3D 디지털트윈', probe: null },
  { path: '/assets', heading: '설비 건전성', probe: '원유 이송 펌프' },
  { path: '/work-orders', heading: '작업오더 관리', probe: 'WO-2026-0011' },
  { path: '/permits', heading: '작업허가(PTW)', probe: 'PTW-2026-0001' },
  { path: '/gas-ppe', heading: '가스·PPE 관제', probe: 'GD-102' },
  { path: '/assistant', heading: '안전 AI 어시스턴트', probe: null },
  { path: '/soft-sensor', heading: '소프트센서·품질', probe: 'MAPE' },
  { path: '/energy', heading: '에너지 최적화', probe: '예상 절감 효과' },
  { path: '/model-ops', heading: 'AI 모델 운영', probe: 'pump-anomaly' },
  { path: '/simulator', heading: '시뮬레이터 제어', probe: null },
]

test.describe('console navigation in mock mode', () => {
  for (const screen of SCREENS) {
    test(`renders ${screen.path}`, async ({ page }) => {
      const pageErrors: string[] = []
      page.on('pageerror', (error) => pageErrors.push(error.message))
      await page.goto(screen.path)
      await expect(page.getByRole('heading', { level: 1, name: screen.heading })).toBeVisible()
      if (screen.probe) await expect(page.getByText(screen.probe, { exact: false }).first()).toBeVisible()
      expect(pageErrors).toEqual([])
    })
  }

  test('sidebar navigates between screens and live stream connects', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('live-status')).toContainText('실시간')
    const nav = page.getByRole('navigation')
    await nav.getByRole('link', { name: /설비 건전성/ }).click()
    await expect(page).toHaveURL(/\/assets$/)
    await nav.getByRole('link', { name: /작업허가/ }).click()
    await expect(page).toHaveURL(/\/permits$/)
    await page.getByRole('button', { name: 'EN' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Permit')
  })
})
