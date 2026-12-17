import { expect, test } from '@playwright/test'

test.describe('permit to work approval', () => {
  test('approval with overlapping work is blocked with SIMOPS_CONFLICT', async ({ page }) => {
    await page.goto('/permits/PTW-2026-0001')
    await expect(page.getByTestId('simops-warning')).toBeVisible()
    await page.getByRole('button', { name: '승인', exact: true }).click()
    const error = page.getByTestId('permit-action-error')
    await expect(error).toBeVisible()
    await expect(error.getByTestId('error-code')).toHaveText('SIMOPS_CONFLICT')
    await expect(error).toContainText('PTW-2026-0002')
  })

  test('stale gas test returns GAS_TEST_REQUIRED and reverts the permit', async ({ page }) => {
    await page.goto('/permits/PTW-2026-0004')
    await page.getByRole('button', { name: '승인', exact: true }).click()
    await expect(page.getByTestId('permit-action-error').getByTestId('error-code')).toHaveText('GAS_TEST_REQUIRED')
    await expect(page.getByLabel('H2S (ppm)')).toBeVisible()
  })

  test('gas test FAIL then PASS, LOTO, and approval succeeds', async ({ page }) => {
    await page.goto('/permits/PTW-2026-0003')
    await page.getByLabel('H2S (ppm)').fill('14')
    await page.getByRole('button', { name: '측정 결과 등록' }).click()
    await expect(page.getByTestId('gas-test-fail')).toContainText('H2S')

    await page.getByLabel('H2S (ppm)').fill('0')
    await page.getByRole('button', { name: '측정 결과 등록' }).click()
    await expect(page.getByTestId('gas-test-pass')).toBeVisible()

    await page.getByRole('button', { name: 'LOTO 확인 등록' }).click()
    await page.getByRole('button', { name: '승인', exact: true }).click()
    await expect(page.getByRole('button', { name: '작업 시작' })).toBeVisible()
    await expect(page.getByTestId('permit-action-error')).toHaveCount(0)
  })
})
