import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader, Panel } from '../../components/Panel'
import { EmptyState } from '../../components/StatusViews'
import { getConfig } from '../../config/runtimeConfig'

export default function TwinPage() {
  const { t } = useTranslation()
  const twinUrl = getConfig().links.twin
  const [embedded, setEmbedded] = useState(false)

  return (
    <div className="stack">
      <PageHeader
        title={t('twin.title')}
        description={t('twin.description')}
        code="UI-10"
        actions={
          twinUrl ? (
            <>
              <button type="button" className="btn" aria-pressed={embedded} onClick={() => setEmbedded((value) => !value)}>
                {embedded ? t('twin.hideEmbed') : t('twin.embed')}
              </button>
              <a className="btn btn-primary" href={twinUrl} target="_blank" rel="noreferrer">
                {t('twin.open')} ↗
              </a>
            </>
          ) : undefined
        }
      />
      {!twinUrl ? (
        <Panel>
          <EmptyState message={t('twin.notConfigured')} />
        </Panel>
      ) : embedded ? (
        <iframe className="iframe-frame" src={twinUrl} title={t('twin.title')} loading="lazy" />
      ) : (
        <Panel>
          <div className="grid grid-2" style={{ alignItems: 'center' }}>
            <svg viewBox="0 0 320 200" role="img" aria-label={t('twin.previewAria')} style={{ width: '100%', maxWidth: 420 }}>
              <polygon points="40,150 160,190 280,150 160,110" fill="var(--surface-3)" stroke="var(--border-strong)" />
              <rect x="70" y="100" width="40" height="40" fill="var(--vessel)" stroke="var(--series-2)" />
              <ellipse cx="200" cy="80" rx="18" ry="6" fill="var(--vessel)" stroke="var(--series-1)" />
              <rect x="182" y="80" width="36" height="70" fill="var(--vessel)" stroke="var(--series-1)" />
              <ellipse cx="200" cy="150" rx="18" ry="6" fill="var(--vessel)" stroke="var(--series-1)" />
              <circle cx="140" cy="150" r="10" fill="var(--vessel)" stroke="var(--status-critical)" className="blink" />
            </svg>
            <div className="stack" style={{ gap: 8 }}>
              <p style={{ margin: 0 }}>{t('twin.body')}</p>
              <ul className="small secondary" style={{ margin: 0, paddingLeft: 18 }}>
                <li>{t('twin.feature1')}</li>
                <li>{t('twin.feature2')}</li>
                <li>{t('twin.feature3')}</li>
              </ul>
              <div className="small muted mono">{twinUrl}</div>
            </div>
          </div>
        </Panel>
      )}
    </div>
  )
}
