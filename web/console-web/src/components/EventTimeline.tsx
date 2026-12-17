import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LiveEventEnvelope, LiveEventKind } from '../api/types'
import { eventTone, eventText, useDescribeEvent } from '../lib/eventText'
import { formatTime } from '../lib/format'
import { Badge } from './Badges'
import { EmptyState } from './StatusViews'

const KINDS: LiveEventKind[] = ['ANOMALY', 'GAS_ALARM', 'PPE', 'SOFTSENSOR', 'PLANT_EVENT']

interface EventTimelineProps {
  events: LiveEventEnvelope[]
  limit?: number
  filterable?: boolean
}

export function EventTimeline({ events, limit = 40, filterable = true }: EventTimelineProps) {
  const { t } = useTranslation()
  const describe = useDescribeEvent()
  const [activeKinds, setActiveKinds] = useState<Set<LiveEventKind>>(() => new Set(KINDS))
  const visible = useMemo(() => events.filter((event) => activeKinds.has(event.kind)).slice(0, limit), [events, activeKinds, limit])

  return (
    <div>
      {filterable && (
        <div className="row" style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)' }} role="group" aria-label={t('events.filter')}>
          {KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="btn btn-sm"
              aria-pressed={activeKinds.has(kind)}
              style={activeKinds.has(kind) ? { borderColor: 'var(--accent)' } : { opacity: 0.6 }}
              onClick={() =>
                setActiveKinds((current) => {
                  const next = new Set(current)
                  if (next.has(kind)) next.delete(kind)
                  else next.add(kind)
                  return next
                })
              }
            >
              {t(`eventKind.${kind}`)}
            </button>
          ))}
        </div>
      )}
      {visible.length === 0 ? (
        <EmptyState message={t('events.none')} />
      ) : (
        <ol className="timeline" aria-live="polite" aria-relevant="additions">
          {visible.map((event, index) => {
            const plantType = event.kind === 'PLANT_EVENT' ? eventText(event.payload?.['type']) : ''
            return (
              <li key={`${event.kind}-${event.ts}-${index}`}>
                <time dateTime={new Date(event.ts).toISOString()}>{formatTime(event.ts)}</time>
                <span>
                  <Badge tone={eventTone(event)} label={plantType ? t(`plantEventType.${plantType}`, { defaultValue: plantType }) : t(`eventKind.${event.kind}`)} />
                </span>
                <span>{describe(event)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
