import { useTranslation } from 'react-i18next'
import type { LiveEventEnvelope } from '../api/types'
import { formatNumber } from './format'
import type { Tone } from './tones'

export function eventText(value: unknown): string {
  return value === undefined || value === null ? '' : String(value)
}

function numeric(value: unknown, digits = 1): string {
  return typeof value === 'number' ? formatNumber(value, digits) : eventText(value)
}

export function eventTone(event: LiveEventEnvelope): Tone {
  const payload = event.payload ?? {}
  switch (event.kind) {
    case 'ANOMALY':
      return payload['severity'] === 'CRITICAL' ? 'critical' : payload['severity'] === 'WARNING' ? 'warning' : 'good'
    case 'GAS_ALARM':
      if (payload['state'] === 'CLEARED') return 'good'
      return payload['level'] === 'SECOND' ? 'critical' : 'warning'
    case 'PPE':
      return 'serious'
    case 'SOFTSENSOR':
      return 'info'
    default:
      return payload['type'] === 'GAS_TEST' || payload['type'] === 'INCIDENT' ? 'warning' : 'neutral'
  }
}

export function useDescribeEvent() {
  const { t } = useTranslation()
  return (event: LiveEventEnvelope): string => {
    const payload = event.payload ?? {}
    switch (event.kind) {
      case 'ANOMALY':
        return t(typeof payload['rulHours'] === 'number' ? 'events.anomaly' : 'events.anomalyNoRul', {
          equipment: eventText(payload['equipmentId']),
          score: numeric(payload['score'], 2),
          severity: t(`severity.${eventText(payload['severity'])}`, { defaultValue: eventText(payload['severity']) }),
          rul: numeric(payload['rulHours'], 1),
        })
      case 'GAS_ALARM':
        return t('events.gasAlarm', {
          detector: eventText(payload['detectorId']),
          gas: eventText(payload['gas']),
          value: numeric(payload['value'], 1),
          unit: eventText(payload['unit']),
          level: t(`gasLevel.${eventText(payload['level'])}`, { defaultValue: eventText(payload['level']) }),
          state: t(`gasAlarmState.${eventText(payload['state'])}`, { defaultValue: eventText(payload['state']) }),
        })
      case 'PPE':
        return t('events.ppe', {
          camera: eventText(payload['cameraId']),
          zone: eventText(payload['zone']),
          violation: t(`ppeViolation.${eventText(payload['violation'])}`, { defaultValue: eventText(payload['violation']) }),
          confidence: numeric(typeof payload['confidence'] === 'number' ? payload['confidence'] * 100 : payload['confidence'], 0),
        })
      case 'SOFTSENSOR':
        return t('events.softSensor', { value: numeric(payload['value'], 1), lo: numeric(payload['ciLo'], 1), hi: numeric(payload['ciHi'], 1) })
      default:
        return [eventText(payload['refId']), eventText(payload['message'])].filter(Boolean).join(' · ') || eventText(payload['type'])
    }
  }
}
