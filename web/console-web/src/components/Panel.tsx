import type { ReactNode } from 'react'

interface PanelProps {
  title?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children: ReactNode
  flush?: boolean
  className?: string
  id?: string
}

export function Panel({ title, subtitle, actions, children, flush, className, id }: PanelProps) {
  const headingId = id ? `${id}-title` : undefined
  return (
    <section className={`panel${className ? ` ${className}` : ''}`} aria-labelledby={headingId} id={id}>
      {(title || actions) && (
        <header className="panel-header">
          <div>
            {title && (
              <h2 className="panel-title" id={headingId}>
                {title}
              </h2>
            )}
            {subtitle && <p className="panel-subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      <div className={`panel-body${flush ? ' flush' : ''}`}>{children}</div>
    </section>
  )
}

interface PageHeaderProps {
  title: ReactNode
  description?: ReactNode
  code?: string
  actions?: ReactNode
}

export function PageHeader({ title, description, code, actions }: PageHeaderProps) {
  return (
    <div className="page-header">
      <div>
        <h1>
          {title}
          {code && <span className="badge info" style={{ marginLeft: 10, verticalAlign: 3 }}>{code}</span>}
        </h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  )
}
