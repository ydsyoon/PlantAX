import { useTranslation } from 'react-i18next'
import { useAuth } from '../auth/authContext'
import { ALL_ROLES, isRole } from '../auth/roles'
import { isMockMode } from '../config/runtimeConfig'
import { formatSimClock } from '../lib/format'
import { useTheme } from '../lib/themeContext'
import { useLive } from '../live/liveContext'
import { LanguageToggle } from './LanguageToggle'

interface TopBarProps {
  title: string
  code?: string
  menuOpen: boolean
  onToggleMenu: () => void
}

export function TopBar({ title, code, menuOpen, onToggleMenu }: TopBarProps) {
  const { t } = useTranslation()
  const { theme, toggleTheme } = useTheme()
  const auth = useAuth()
  const connection = useLive((state) => state.connection)
  const simClockH = useLive((state) => state.simClockH)

  return (
    <header className="topbar">
      <button
        type="button"
        className="btn btn-ghost icon-btn menu-toggle"
        aria-label={t('app.toggleMenu')}
        aria-expanded={menuOpen}
        onClick={onToggleMenu}
      >
        ☰
      </button>
      <div className="topbar-title">
        {title}
        {code && <span className="muted small mono hide-mobile" style={{ marginLeft: 8 }}>{code}</span>}
      </div>
      <div className="topbar-spacer" />
      {isMockMode && (
        <span className="badge warning" title={t('app.mockModeHint')}>
          {t('app.mockMode')}
        </span>
      )}
      <span className="chip" role="status" aria-live="polite" data-testid="live-status">
        <span className={`conn-dot ${connection}`} aria-hidden="true" />
        <span className="hide-mobile">{t(`connection.${connection}`)}</span>
        <span className="mono small hide-mobile" title={t('app.simClock')}>
          {formatSimClock(simClockH)}
        </span>
      </span>
      <LanguageToggle />
      <button
        type="button"
        className="btn btn-ghost icon-btn"
        onClick={toggleTheme}
        aria-label={theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark')}
        title={theme === 'dark' ? t('app.switchToLight') : t('app.switchToDark')}
      >
        {theme === 'dark' ? '☀' : '☾'}
      </button>
      {auth.mode === 'anonymous' ? (
        <label className="row small hide-mobile" style={{ gap: 6 }}>
          <span className="secondary hide-compact">{t('app.devRole')}</span>
          <select
            className="input"
            style={{ width: 'auto', minHeight: 30, padding: '3px 8px' }}
            value={auth.roles[0] ?? ''}
            onChange={(event) => {
              const value = event.target.value
              auth.setDevRoles(isRole(value) ? [value] : [])
            }}
          >
            {ALL_ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`roles.${role}`)}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="row small">
          <span className="hide-mobile" title={auth.roles.join(', ')}>
            {auth.userName}
            <span className="muted"> · {auth.roles.map((role) => t(`roles.${role}`)).join(', ') || t('app.noRoles')}</span>
          </span>
          <button type="button" className="btn btn-sm" onClick={auth.logout}>
            {t('app.logout')}
          </button>
        </div>
      )}
    </header>
  )
}
