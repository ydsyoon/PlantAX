import { useTranslation } from 'react-i18next'

import { severityTone, type Tone } from '../lib/tones'

const toneIcon: Record<Tone, string> = {
  good: '●',
  warning: '▲',
  serious: '◆',
  critical: '■',
  info: '●',
  neutral: '○',
}

export function Badge({ tone, label, title }: { tone: Tone; label: string; title?: string }) {
  return (
    <span className={`badge ${tone === 'neutral' ? '' : tone}`} title={title}>
      <span aria-hidden="true" style={{ fontSize: 9 }}>
        {toneIcon[tone]}
      </span>
      {label}
    </span>
  )
}

export function SeverityBadge({ severity }: { severity: string | null | undefined }) {
  const { t } = useTranslation()
  const value = severity ?? 'UNKNOWN'
  return <Badge tone={severityTone(value)} label={t(`severity.${value}`, { defaultValue: value })} />
}

export function GasLevelBadge({ level }: { level: string }) {
  const { t } = useTranslation()
  return <Badge tone={severityTone(level)} label={t(`gasLevel.${level}`, { defaultValue: level })} />
}

const permitTone: Record<string, Tone> = {
  REQUESTED: 'neutral',
  RISK_ASSESSED: 'info',
  GAS_TEST_PENDING: 'warning',
  LOTO_PENDING: 'warning',
  APPROVAL_PENDING: 'info',
  APPROVED: 'good',
  IN_PROGRESS: 'good',
  CLOSED: 'neutral',
  REJECTED: 'critical',
  CANCELLED: 'neutral',
}

export function PermitStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  return <Badge tone={permitTone[status] ?? 'neutral'} label={t(`permitStatus.${status}`, { defaultValue: status })} />
}

const workOrderTone: Record<string, Tone> = {
  DRAFT: 'neutral',
  REQUESTED: 'info',
  PLANNED: 'info',
  APPROVED: 'good',
  IN_PROGRESS: 'warning',
  COMPLETED: 'good',
  EVALUATED: 'good',
  REJECTED: 'critical',
  CANCELLED: 'neutral',
}

export function WorkOrderStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation()
  return <Badge tone={workOrderTone[status] ?? 'neutral'} label={t(`woStatus.${status}`, { defaultValue: status })} />
}

const priorityTone: Record<string, Tone> = { P1: 'critical', P2: 'warning', P3: 'neutral' }

export function PriorityBadge({ priority }: { priority: string }) {
  return <Badge tone={priorityTone[priority] ?? 'neutral'} label={priority} />
}
