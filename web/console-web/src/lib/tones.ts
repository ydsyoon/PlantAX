export type Tone = 'good' | 'warning' | 'serious' | 'critical' | 'info' | 'neutral'

export function severityTone(severity: string | null | undefined): Tone {
  switch (severity) {
    case 'CRITICAL':
    case 'SECOND':
      return 'critical'
    case 'WARNING':
    case 'FIRST':
      return 'warning'
    case 'NORMAL':
      return 'good'
    default:
      return 'neutral'
  }
}
