import { useTranslation } from 'react-i18next'
import type { PermitStatus } from '../../api/types'
import { PERMIT_FLOW, permitStepIndex } from '../../lib/workflow'

export function PermitStepper({ status, history }: { status: PermitStatus; history: Array<{ from: string | null; to: string }> }) {
  const { t } = useTranslation()
  const halted = status === 'REJECTED' || status === 'CANCELLED'
  const lastReached = halted
    ? Math.max(...history.map((entry) => permitStepIndex((entry.from ?? 'REQUESTED') as PermitStatus)), 0)
    : permitStepIndex(status)
  return (
    <ol className="stepper" aria-label={t('permits.progress')}>
      {PERMIT_FLOW.map((step, index) => {
        const done = index < lastReached || (!halted && status === 'CLOSED' && index === lastReached)
        const current = index === lastReached && !done
        const className = [done ? 'done' : '', current ? (halted ? 'current halted' : 'current') : ''].join(' ').trim()
        return (
          <li key={step} className={className || undefined} aria-current={current ? 'step' : undefined}>
            <span className="step-dot" aria-hidden="true">
              {done ? '✓' : current && halted ? '!' : index + 1}
            </span>
            <span>{t(`permitStatus.${step}`)}</span>
          </li>
        )
      })}
    </ol>
  )
}
