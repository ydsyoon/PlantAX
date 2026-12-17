import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useApi } from '../../api/apiContext'
import type { Permit } from '../../api/types'
import { Badge } from '../../components/Badges'
import { Panel } from '../../components/Panel'
import { ApiErrorAlert, EmptyState } from '../../components/StatusViews'
import { formatDateTime } from '../../lib/format'

export function RiskAssessmentPanel({ permit }: { permit: Permit }) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const risk = permit.riskAssessment
  const regenerate = useMutation({
    mutationFn: () => api.she.regenerateRisk(permit.permitNo),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['she', 'permit', permit.permitNo] }),
  })
  const editable = ['REQUESTED', 'RISK_ASSESSED'].includes(permit.status)

  return (
    <Panel
      title={t('permits.risk.title')}
      subtitle={risk ? t('permits.risk.generated', { model: risk.model, at: formatDateTime(risk.generatedAt) }) : undefined}
      actions={
        <>
          {risk && <Badge tone={risk.confirmed ? 'good' : 'warning'} label={risk.confirmed ? t('permits.risk.confirmed') : t('permits.risk.draft')} />}
          {editable && (
            <button type="button" className="btn btn-sm" disabled={regenerate.isPending} onClick={() => regenerate.mutate()}>
              {regenerate.isPending ? t('permits.risk.regenerating') : t('permits.risk.regenerate')}
            </button>
          )}
        </>
      }
    >
      {regenerate.isError && <ApiErrorAlert error={regenerate.error} />}
      {!risk ? (
        <EmptyState message={t('permits.risk.pending')} />
      ) : (
        <div className="grid grid-3" style={{ gap: 12 }}>
          <div>
            <h3 className="small secondary" style={{ margin: '0 0 6px' }}>
              {t('permits.risk.hazards')}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {risk.hazards.map((hazard) => (
                <li key={hazard}>{hazard}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="small secondary" style={{ margin: '0 0 6px' }}>
              {t('permits.risk.controls')}
            </h3>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {risk.controls.map((control) => (
                <li key={control}>{control}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="small secondary" style={{ margin: '0 0 6px' }}>
              {t('permits.risk.ppe')}
            </h3>
            <div className="row">
              {risk.requiredPpe.map((ppe) => (
                <span className="chip" key={ppe}>
                  {ppe}
                </span>
              ))}
            </div>
            <h3 className="small secondary" style={{ margin: '14px 0 6px' }}>
              {t('permits.risk.sources')}
            </h3>
            {risk.sources.length === 0 ? (
              <span className="small muted">{t('permits.risk.noSources')}</span>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18 }} className="small">
                {risk.sources.map((source) => (
                  <li key={`${source.docId}-${source.chunkId}`}>
                    <Link to={`/assistant?doc=${encodeURIComponent(source.docId)}&q=${encodeURIComponent(source.title)}`}>{source.title}</Link>{' '}
                    <span className="mono muted">
                      {source.docId}#{source.chunkId}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Panel>
  )
}
