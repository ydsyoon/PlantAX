import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useTranslation } from 'react-i18next'
import { getConfig } from '../config/runtimeConfig'
import { NAV_GROUPS, navItemForPath } from './navigation'
import { TopBar } from './TopBar'

export function AppShell() {
  const { t } = useTranslation()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const config = getConfig()
  const current = navItemForPath(location.pathname)

  useEffect(() => {
    const title = current ? t(current.labelKey) : ''
    document.title = title ? `${title} · PlantAX` : 'PlantAX Console'
  }, [current, t])

  const externalLinks = [
    { key: 'grafana', href: config.links.grafana },
    { key: 'camunda', href: config.links.camunda },
    { key: 'ignition', href: config.links.ignition },
    { key: 'mobile', href: config.links.mobile },
  ].filter((link) => Boolean(link.href))

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        {t('app.skipToContent')}
      </a>
      <aside className={`sidebar${menuOpen ? ' open' : ''}`} aria-label={t('app.navigation')}>
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="6" fill="var(--surface-3)" />
            <path d="M8 24V10h6a5 5 0 0 1 0 10h-6" fill="none" stroke="var(--series-1)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M18 24l3-7 3 7M19.2 21.5h3.6" fill="none" stroke="var(--series-3)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div>
            PlantAX
            <small>{t('app.site')}</small>
          </div>
        </div>
        <nav>
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.labelKey}>
              <div className="nav-group-title">{t(group.labelKey)}</div>
              {group.items.map((item) => (
                <NavLink key={item.path} to={item.path} end={item.path === '/'} className="nav-link" onClick={() => setMenuOpen(false)}>
                  <span aria-hidden="true" style={{ width: 16, textAlign: 'center' }}>
                    {item.icon}
                  </span>
                  <span>{t(item.labelKey)}</span>
                  {item.code && <span className="nav-code">{item.code}</span>}
                </NavLink>
              ))}
            </div>
          ))}
          <div className="nav-group">
            <div className="nav-group-title">{t('nav.group.external')}</div>
            {externalLinks.map((link) => (
              <a key={link.key} className="nav-link" href={link.href} target="_blank" rel="noreferrer">
                <span aria-hidden="true" style={{ width: 16, textAlign: 'center' }}>
                  ↗
                </span>
                <span>{t(`nav.external.${link.key}`)}</span>
                <span className="visually-hidden">{t('common.opensNewWindow')}</span>
              </a>
            ))}
          </div>
        </nav>
      </aside>
      <div className={`mobile-backdrop${menuOpen ? ' open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <TopBar title={current ? t(current.labelKey) : ''} code={current?.code} menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
      <main className="main" id="main-content" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  )
}
