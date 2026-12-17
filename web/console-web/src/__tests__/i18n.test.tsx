import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useTranslation } from 'react-i18next'
import { describe, expect, it } from 'vitest'
import { LanguageToggle } from '../app/LanguageToggle'
import { i18n, LANGUAGE_STORAGE_KEY } from '../i18n'
import { en } from '../i18n/en'
import { ko } from '../i18n/ko'
import { renderWithProviders } from '../test/renderWithProviders'

function flattenKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) => flattenKeys(child, prefix ? `${prefix}.${key}` : key))
}

function NavLabel() {
  const { t } = useTranslation()
  return <h1>{t('nav.overview')}</h1>
}

describe('i18n', () => {
  it('has identical key sets for Korean and English', () => {
    expect(flattenKeys(en).sort()).toEqual(flattenKeys(ko).sort())
  })

  it('defaults to Korean and switches to English with the toggle', async () => {
    renderWithProviders(
      <>
        <LanguageToggle />
        <NavLabel />
      </>,
    )
    expect(screen.getByRole('heading')).toHaveTextContent('플랜트 종합 현황')
    await userEvent.setup().click(screen.getByRole('button', { name: 'EN' }))
    expect(screen.getByRole('heading')).toHaveTextContent('Plant overview')
    expect(screen.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true')
    expect(document.documentElement.lang).toBe('en')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en')
    await act(async () => {
      await i18n.changeLanguage('ko')
    })
    expect(screen.getByRole('heading')).toHaveTextContent('플랜트 종합 현황')
  })
})
