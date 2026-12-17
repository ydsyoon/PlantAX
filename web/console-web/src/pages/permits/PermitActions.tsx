import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import { ApiError } from '../../api/http'
import type { Permit, PermitAction, SimopsConflict } from '../../api/types'
import { useAuth } from '../../auth/authContext'
import { hasCapability, type Capability } from '../../auth/roles'
import { ApiErrorAlert } from '../../components/StatusViews'
import { permitActions } from '../../lib/workflow'

type ButtonAction = Exclude<PermitAction, 'GAS_TEST' | 'LOTO'>

const REQUIRED_CAPABILITY: Partial<Record<ButtonAction, Capability>> = {
  CONFIRM_RISK: 'permit.confirmRisk',
  APPROVE: 'permit.approve',
  REJECT: 'permit.reject',
}

const BUTTON_ORDER: ButtonAction[] = ['CONFIRM_RISK', 'APPROVE', 'REJECT', 'START', 'CLOSE', 'CANCEL']

function conflictsFrom(error: unknown): SimopsConflict[] {
  if (!(error instanceof ApiError) || error.code !== 'SIMOPS_CONFLICT') return []
  const conflicts = error.details?.['conflicts'] ?? error.details?.['simopsConflicts']
  return Array.isArray(conflicts) ? (conflicts as SimopsConflict[]) : []
}

export function PermitActions({ permit }: { permit: Permit }) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const { roles } = useAuth()
  const [rejectReason, setRejectReason] = useState('')
  const [rejecting, setRejecting] = useState(false)

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['she', 'permit', permit.permitNo] })
    void queryClient.invalidateQueries({ queryKey: ['she', 'permits'] })
  }

  const mutation = useMutation({
    mutationFn: async (action: ButtonAction) => {
      switch (action) {
        case 'CONFIRM_RISK':
          return api.she.confirmRisk(permit.permitNo)
        case 'APPROVE':
          return api.she.approve(permit.permitNo)
        case 'REJECT':
          return api.she.reject(permit.permitNo, rejectReason)
        case 'START':
          return api.she.start(permit.permitNo)
        case 'CLOSE':
          return api.she.close(permit.permitNo)
        case 'CANCEL':
          return api.she.cancel(permit.permitNo)
      }
    },
    onSuccess: () => {
      setRejecting(false)
      setRejectReason('')
      invalidate()
    },
    onError: invalidate,
  })

  const available = permitActions(permit.status, permit.allowedActions)
  const buttons = BUTTON_ORDER.filter((action) => available.includes(action))
  const visible = buttons.filter((action) => {
    const capability = REQUIRED_CAPABILITY[action]
    return !capability || hasCapability(roles, capability)
  })
  const hidden = buttons.filter((action) => !visible.includes(action))
  const conflicts = conflictsFrom(mutation.error)
  const failedAction = mutation.variables

  if (buttons.length === 0) {
    return <div className="small muted">{t('permits.noActions')}</div>
  }

  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row">
        {visible.map((action) =>
          action === 'REJECT' ? (
            <button key={action} type="button" className="btn btn-danger" disabled={mutation.isPending} onClick={() => setRejecting((open) => !open)} aria-expanded={rejecting}>
              {t(`permitAction.${action}`)}
            </button>
          ) : (
            <button
              key={action}
              type="button"
              className={`btn ${action === 'CANCEL' ? 'btn-danger' : action === 'APPROVE' || action === 'CONFIRM_RISK' ? 'btn-primary' : ''}`}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(action)}
            >
              {t(`permitAction.${action}`)}
            </button>
          ),
        )}
      </div>
      {rejecting && (
        <form
          className="row"
          onSubmit={(event) => {
            event.preventDefault()
            mutation.mutate('REJECT')
          }}
        >
          <div className="field" style={{ flex: 1, minWidth: 220 }}>
            <label htmlFor="reject-reason">{t('permits.rejectReason')}</label>
            <input id="reject-reason" required value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} />
          </div>
          <button type="submit" className="btn btn-danger" style={{ alignSelf: 'flex-end' }} disabled={mutation.isPending}>
            {t('permits.confirmReject')}
          </button>
        </form>
      )}
      {hidden.length > 0 && (
        <div className="small muted" data-testid="role-hint">
          {t('permits.roleHint', { actions: hidden.map((action) => t(`permitAction.${action}`)).join(', ') })}
        </div>
      )}
      {mutation.isError && (
        <div data-testid="permit-action-error">
          <ApiErrorAlert error={mutation.error} title={t('permits.actionFailed', { action: failedAction ? t(`permitAction.${failedAction}`) : '' })} />
          {conflicts.length > 0 && (
            <ul className="small" style={{ marginTop: 6 }}>
              {conflicts.map((conflict) => (
                <li key={conflict.permitNo}>
                  <span className="mono">{conflict.permitNo}</span> · {conflict.equipmentId} · {t(`permitStatus.${conflict.status}`, { defaultValue: conflict.status })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {mutation.isSuccess && failedAction && (
        <div className="alert good" role="status">
          {t('permits.actionDone', { action: t(`permitAction.${failedAction}`) })}
        </div>
      )}
    </div>
  )
}
