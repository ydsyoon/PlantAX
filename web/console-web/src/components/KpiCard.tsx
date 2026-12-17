import type { ReactNode } from 'react'

interface KpiCardProps {
  label: string
  value: ReactNode
  unit?: string
  foot?: ReactNode
  badge?: ReactNode
  loading?: boolean
  error?: boolean
}

export function KpiCard({ label, value, unit, foot, badge, loading, error }: KpiCardProps) {
  return (
    <div className="panel kpi" role="group" aria-label={label}>
      <div className="kpi-label">
        <span>{label}</span>
        {badge}
      </div>
      {loading ? (
        <div className="skeleton" style={{ height: 30, marginTop: 8, width: '70%' }} aria-hidden="true" />
      ) : (
        <div className="kpi-value num">
          {error ? <span className="muted">–</span> : value}
          {unit && !error && <span className="kpi-unit">{unit}</span>}
        </div>
      )}
      {foot && <div className="kpi-foot">{foot}</div>}
    </div>
  )
}
