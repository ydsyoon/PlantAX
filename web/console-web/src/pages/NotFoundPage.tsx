import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <div className="state-box" style={{ minHeight: '50vh' }}>
      <h1 style={{ margin: 0 }}>404</h1>
      <p>{t('app.notFound')}</p>
      <Link to="/" className="btn btn-primary">
        {t('nav.overview')}
      </Link>
    </div>
  )
}
