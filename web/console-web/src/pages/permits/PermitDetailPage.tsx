import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { Permit } from '../../api/types'
import { useAuth } from '../../auth/authContext'
import { Badge, PermitStatusBadge } from '../../components/Badges'
import { PageHeader, Panel } from '../../components/Panel'
import { EmptyState, QueryView } from '../../components/StatusViews'
import { formatDateTime, formatNumber } from '../../lib/format'
import { permitActions } from '../../lib/workflow'
import { GasTestForm } from './GasTestForm'
import { LotoForm } from './LotoForm'
import { PermitActions } from './PermitActions'
import { PermitStepper } from './PermitStepper'
import { RiskAssessmentPanel } from './RiskAssessmentPanel'

function SimopsWarning({ permit }: { permit: Permit }) {
  const { t } = useTranslation()
  if (!permit.simopsConflicts || permit.simopsConflicts.length === 0) return null
  return (
    <div className="alert warning" role="alert" data-testid="simops-warning">
      <span aria-hidden="true">▲</span>
      <div>
        <div className="alert-title">{t('permits.simops.title')}</div>
        <div className="small">{t('permits.simops.description')}</div>
        <ul className="small">
          {permit.simopsConflicts.map((conflict) => (
            <li key={conflict.permitNo}>
              <Link to={`/permits/${conflict.permitNo}`} className="mono">
                {conflict.permitNo}
              </Link>{' '}
              · {conflict.equipmentId} · {t(`permitStatus.${conflict.status}`, { defaultValue: conflict.status })}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function PermitBody({ permit }: { permit: Permit }) {
  const { t } = useTranslation()
  const { userName } = useAuth()
  const actions = permitActions(permit.status, permit.allowedActions)
  const latestGasTest = permit.gasTests.length > 0 ? permit.gasTests[permit.gasTests.length - 1] : null

  return (
    <div className="stack">
      <Panel>
        <PermitStepper status={permit.status} history={permit.history} />
      </Panel>
      <SimopsWarning permit={permit} />
      <div className="grid grid-main-side">
        <Panel title={t('permits.summary')}>
          <dl className="details-list">
            <dt>{t('common.status')}</dt>
            <dd>
              <PermitStatusBadge status={permit.status} />
            </dd>
            <dt>{t('common.equipment')}</dt>
            <dd className="mono">{permit.equipmentId}</dd>
            <dt>{t('permits.fields.workType')}</dt>
            <dd>{t(`workType.${permit.workType}`)}</dd>
            <dt>{t('permits.fields.description')}</dt>
            <dd>{permit.description}</dd>
            <dt>{t('permits.fields.plannedWindow')}</dt>
            <dd>
              {formatDateTime(permit.plannedStart)} – {formatDateTime(permit.plannedEnd)}
            </dd>
            <dt>{t('permits.fields.requestedBy')}</dt>
            <dd>{permit.requestedBy}</dd>
            <dt>{t('permits.fields.workOrder')}</dt>
            <dd className="mono">{permit.workOrderNo ?? '–'}</dd>
            {permit.processInstanceKey && (
              <>
                <dt>{t('permits.fields.process')}</dt>
                <dd className="mono small">{permit.processInstanceKey}</dd>
              </>
            )}
          </dl>
        </Panel>
        <Panel title={t('permits.decision')}>
          <PermitActions permit={permit} />
        </Panel>
      </div>
      <RiskAssessmentPanel permit={permit} />
      <div className="grid grid-2">
        <Panel
          title={t('permits.gasTest.title')}
          actions={latestGasTest ? <Badge tone={latestGasTest.result === 'PASS' ? 'good' : 'critical'} label={t(`gasTestResult.${latestGasTest.result}`)} /> : undefined}
        >
          <div className="stack" style={{ gap: 12 }}>
            {actions.includes('GAS_TEST') ? (
              <GasTestForm permitNo={permit.permitNo} workType={permit.workType} defaultMeasuredBy={userName || 'sm1'} />
            ) : (
              <div className="small muted">{t('permits.gasTest.notNow')}</div>
            )}
            {permit.gasTests.length > 0 && (
              <table className="data">
                <caption className="visually-hidden">{t('permits.gasTest.history')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('common.time')}</th>
                    <th scope="col" className="num">H2S</th>
                    <th scope="col" className="num">LEL</th>
                    <th scope="col" className="num">O2</th>
                    <th scope="col">{t('permits.gasTest.result')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...permit.gasTests].reverse().map((test) => (
                    <tr key={test.id}>
                      <td>
                        {formatDateTime(test.measuredAt)} <span className="muted small">{test.measuredBy}</span>
                      </td>
                      <td className="num">{formatNumber(test.h2sPpm, 1)}</td>
                      <td className="num">{formatNumber(test.lelPct, 1)}</td>
                      <td className="num">{formatNumber(test.o2Pct, 1)}</td>
                      <td>
                        <Badge tone={test.result === 'PASS' ? 'good' : 'critical'} label={t(`gasTestResult.${test.result}`)} />
                        {test.violations.length > 0 && <div className="small secondary">{test.violations.join(', ')}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
        <Panel title={t('permits.loto.title')}>
          <div className="stack" style={{ gap: 12 }}>
            {actions.includes('LOTO') ? (
              <LotoForm permitNo={permit.permitNo} equipmentId={permit.equipmentId} defaultVerifiedBy={userName || 'mt1'} />
            ) : (
              <div className="small muted">{t('permits.loto.notNow')}</div>
            )}
            {permit.lotoPoints.length > 0 && (
              <table className="data">
                <caption className="visually-hidden">{t('permits.loto.verifiedPoints')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('permits.loto.tag')}</th>
                    <th scope="col">{t('permits.loto.type')}</th>
                    <th scope="col">{t('permits.loto.lockNo')}</th>
                    <th scope="col">{t('permits.loto.verifiedBy')}</th>
                  </tr>
                </thead>
                <tbody>
                  {permit.lotoPoints.map((point) => (
                    <tr key={`${point.tag}-${point.lockNo}`}>
                      <td className="mono">{point.tag}</td>
                      <td>{t(`isolation.${point.isolationType}`)}</td>
                      <td className="mono">{point.lockNo}</td>
                      <td>
                        {point.verifiedBy} <span className="muted small">{formatDateTime(point.verifiedAt)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Panel>
      </div>
      <Panel title={t('common.history')}>
        {permit.history.length === 0 ? (
          <EmptyState message={t('common.noHistory')} />
        ) : (
          <ol className="timeline">
            {permit.history.map((entry, index) => (
              <li key={`${entry.at}-${index}`} style={{ gridTemplateColumns: '110px minmax(0,1fr)' }}>
                <time>{formatDateTime(entry.at)}</time>
                <span>
                  {entry.from ? `${t(`permitStatus.${entry.from}`, { defaultValue: entry.from })} → ` : ''}
                  <strong>{t(`permitStatus.${entry.to}`, { defaultValue: entry.to })}</strong>
                  <span className="muted"> · {entry.by}</span>
                  {entry.comment && <div className="small secondary">{entry.comment}</div>}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  )
}

export default function PermitDetailPage() {
  const { t } = useTranslation()
  const api = useApi()
  const { permitNo = '' } = useParams()
  const permit = useQuery({ queryKey: ['she', 'permit', permitNo], queryFn: () => api.she.permit(permitNo), refetchInterval: 15_000 })

  return (
    <div className="stack">
      <PageHeader
        title={permitNo}
        description={t('permits.detailDescription')}
        code="UI-05"
        actions={
          <Link to="/permits" className="btn btn-sm">
            ← {t('permits.backToList')}
          </Link>
        }
      />
      <QueryView query={permit}>{(data) => <PermitBody permit={data} />}</QueryView>
    </div>
  )
}
