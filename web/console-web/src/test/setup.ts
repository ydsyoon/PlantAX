import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { initI18n } from '../i18n'
import { resetMockDb } from '../mocks/mockDb'
import { mockServer } from '../mocks/server'

initI18n('ko')

beforeAll(() => {
  mockServer.listen({ onUnhandledFrame: 'error' })
})

afterEach(async () => {
  cleanup()
  mockServer.resetHandlers()
  resetMockDb()
  const { i18n } = await import('../i18n')
  if (i18n.language !== 'ko') await i18n.changeLanguage('ko')
  localStorage.clear()
})

afterAll(() => {
  mockServer.close()
})
