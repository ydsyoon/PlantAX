import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { ko } from './ko'

export const SUPPORTED_LANGUAGES = ['ko', 'en'] as const
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]
export const LANGUAGE_STORAGE_KEY = 'plantax.lang'

function storedLanguage(): SupportedLanguage {
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'ko'
  } catch {
    return 'ko'
  }
}

export function initI18n(language: SupportedLanguage = storedLanguage()) {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources: { ko: { translation: ko }, en: { translation: en } },
      lng: language,
      fallbackLng: 'ko',
      supportedLngs: [...SUPPORTED_LANGUAGES],
      interpolation: { escapeValue: false },
      returnNull: false,
      initAsync: false,
    })
    i18n.on('languageChanged', (next) => {
      if (typeof document !== 'undefined') document.documentElement.lang = next
      try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, next)
      } catch {
        return
      }
    })
    if (typeof document !== 'undefined') document.documentElement.lang = language
  } else if (i18n.language !== language) {
    void i18n.changeLanguage(language)
  }
  return i18n
}

export { i18n }
