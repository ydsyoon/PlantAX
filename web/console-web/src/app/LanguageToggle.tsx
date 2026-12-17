import { useTranslation } from 'react-i18next'
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '../i18n'

export function LanguageToggle() {
  const { t, i18n } = useTranslation()
  const current = (i18n.resolvedLanguage ?? i18n.language) as SupportedLanguage
  return (
    <div className="segmented" role="group" aria-label={t('app.language')}>
      {SUPPORTED_LANGUAGES.map((language) => (
        <button
          key={language}
          type="button"
          aria-pressed={current === language}
          lang={language}
          onClick={() => void i18n.changeLanguage(language)}
        >
          {language === 'ko' ? '한국어' : 'EN'}
        </button>
      ))}
    </div>
  )
}
