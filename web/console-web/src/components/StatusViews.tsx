import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { describeError } from '../api/errors'
import { ApiError } from '../api/http'

export function Loading({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <div className="state-box" role="status" aria-live="polite">
      <div className="spinner" aria-hidden="true" />
      <span>{label ?? t('common.loading')}</span>
    </div>
  )
}

interface ErrorStateProps {
  error: unknown
  onRetry?: () => void
  compact?: boolean
}

export function ErrorState({ error, onRetry, compact }: ErrorStateProps) {
  const { t } = useTranslation()
  const { code, message } = describeError(error)
  const network = !(error instanceof ApiError)
  return (
    <div className="state-box error" role="alert" style={compact ? { minHeight: 0, padding: 12 } : undefined}>
      <strong>{network ? t('common.serviceUnavailable') : t('common.requestFailed')}</strong>
      <span className="small secondary">
        {code && <span className="state-code">{code}</span>} {message}
      </span>
      {onRetry && (
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          {t('common.retry')}
        </button>
      )}
    </div>
  )
}

export function EmptyState({ message, children }: { message?: string; children?: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="state-box">
      <span>{message ?? t('common.empty')}</span>
      {children}
    </div>
  )
}

interface QueryViewProps<T> {
  query: UseQueryResult<T>
  isEmpty?: (data: T) => boolean
  emptyMessage?: string
  loadingLabel?: string
  children: (data: T) => ReactNode
}

export function QueryView<T>({ query, isEmpty, emptyMessage, loadingLabel, children }: QueryViewProps<T>) {
  if (query.isPending) return <Loading label={loadingLabel} />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  const data = query.data as T
  const empty = data === undefined || data === null || (isEmpty ? isEmpty(data) : Array.isArray(data) && data.length === 0)
  if (empty) return <EmptyState message={emptyMessage} />
  return <>{children(data)}</>
}

export function ApiErrorAlert({ error, title }: { error: unknown; title?: string }) {
  const { t } = useTranslation()
  if (!error) return null
  const { code, message } = describeError(error)
  const localizedKey = code ? `errors.${code}` : null
  const localized = localizedKey ? t(localizedKey, { defaultValue: '' }) : ''
  return (
    <div className="alert critical" role="alert">
      <div>
        <div className="alert-title">
          {title ?? t('common.requestFailed')}
          {code && (
            <span className="state-code" style={{ marginLeft: 8 }} data-testid="error-code">
              {code}
            </span>
          )}
        </div>
        {localized && <div>{localized}</div>}
        <div className="small secondary">{message}</div>
      </div>
    </div>
  )
}
