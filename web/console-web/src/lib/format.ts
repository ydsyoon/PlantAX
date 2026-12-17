import i18n from 'i18next'

export function activeLocale(): string {
  return i18n.language?.startsWith('en') ? 'en-US' : 'ko-KR'
}

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '–'
  return new Intl.NumberFormat(activeLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)
}

export function formatInteger(value: number | null | undefined): string {
  return formatNumber(value, 0)
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '–'
  return `${formatNumber(value, digits)}%`
}

export function formatKrw(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '–'
  return new Intl.NumberFormat(activeLocale(), { style: 'currency', currency: 'KRW', maximumFractionDigits: 0 }).format(value)
}

export function toDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = typeof value === 'number' ? new Date(value) : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatTime(value: string | number | null | undefined): string {
  const date = toDate(value)
  if (!date) return '–'
  return new Intl.DateTimeFormat(activeLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(date)
}

export function formatDateTime(value: string | number | null | undefined): string {
  const date = toDate(value)
  if (!date) return '–'
  return new Intl.DateTimeFormat(activeLocale(), {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

export function formatSimClock(hours: number | null | undefined): string {
  if (hours === null || hours === undefined || Number.isNaN(hours)) return '–'
  const totalMinutes = Math.floor(hours * 60)
  const days = Math.floor(totalMinutes / 1440)
  const hh = Math.floor((totalMinutes % 1440) / 60)
  const mm = totalMinutes % 60
  return `D+${days} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export function toLocalInputValue(date: Date): string {
  const offsetMs = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16)
}
