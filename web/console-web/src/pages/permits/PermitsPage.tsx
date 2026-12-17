import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { PermitStatus } from '../../api/types'
import { useCan } from '../../auth/authContext'
import { Badge, PermitStatusBadge } from '../../components/Badges'
import { PageHeader, Panel } from '../../components/Panel'
import { QueryView } from '../../components/StatusViews'
import { formatDateTime } from '../../lib/format'
import { PERMIT_FLOW } from '../../lib/workflow'
import { CreatePermitModal } from './CreatePermitModal'

const FILTERS: Array<PermitStatus | 'ALL' | 'ACTIVE'> = ['ACTIVE', 'ALL', ...PERMIT_FLOW, 'REJECTED', 'CANCELLED']
const ACTIVE_STATUSES: PermitStatus[] = ['REQUESTED', 'RISK_ASSESSED', 'GAS_TEST_PENDING', 'LOTO_PENDING', 'APPROVAL_PENDING', 'APPROVED', 'IN_PROGRESS']

export default function PermitsPage() {
  const { t } = useTranslation()
  const api = useApi()
  const canWrite = useCan('write')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('ACTIVE')
  const [creating, setCreating] = useState(false)
  const permits = useQuery({ queryKey: ['she', 'permits', 'all'], queryFn: () => api.she.permits(), refetchInterval: 15_000 })

  const filtered = useMemo(() => {
    const list = permits.data ?? []
    if (filter === 'ALL') return list
    if (filter === 'ACTIVE') return list.filter((permit) => ACTIVE_STATUSES.includes(permit.status))
    return list.filter((permit) => permit.status === filter)
  }, [permits.data, filter])

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const permit of permits.data ?? []) map.set(permit.status, (map.get(permit.status) ?? 0) + 1)
    return map
  }, [permits.data])

  return (
    <div className="stack">
      <PageHeader
        title={t('permits.title')}
        description={t('permits.description')}
        code="UI-05"
        actions={
          canWrite ? (
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
              + {t('permits.create')}
            </button>
          ) : undefined
        }
      />
      <div className="grid grid-kpi">
        {(['GAS_TEST_PENDING', 'LOTO_PENDING', 'APPROVAL_PENDING', 'IN_PROGRESS'] as const).map((status) => (
          <div className="panel kpi" key={status}>
            <div className="kpi-label">{t(`permitStatus.${status}`)}</div>
            <div className="kpi-value num">{permits.isPending ? '…' : (counts.get(status) ?? 0)}</div>
          </div>
        ))}
      </div>
      <Panel
        title={t('permits.list')}
        actions={
          <label className="row small">
            <span className="secondary">{t('common.filter')}</span>
            <select className="input" style={{ width: 'auto' }} value={filter} onChange={(event) => setFilter(event.target.value as (typeof FILTERS)[number])}>
              {FILTERS.map((option) => (
                <option key={option} value={option}>
                  {option === 'ALL' ? t('common.all') : option === 'ACTIVE' ? t('permits.activeOnly') : t(`permitStatus.${option}`)}
                </option>
              ))}
            </select>
          </label>
        }
        flush
      >
        <QueryView query={permits} isEmpty={() => filtered.length === 0} emptyMessage={t('permits.none')}>
          {() => (
            <div className="table-scroll">
              <table className="data">
                <caption className="visually-hidden">{t('permits.list')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('permits.fields.permitNo')}</th>
                    <th scope="col">{t('common.equipment')}</th>
                    <th scope="col">{t('permits.fields.workType')}</th>
                    <th scope="col">{t('permits.fields.description')}</th>
                    <th scope="col">{t('permits.fields.plannedStart')}</th>
                    <th scope="col">{t('common.status')}</th>
                    <th scope="col">{t('permits.fields.flags')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((permit) => (
                    <tr key={permit.permitNo}>
                      <td>
                        <Link to={`/permits/${permit.permitNo}`} className="mono">
                          {permit.permitNo}
                        </Link>
                      </td>
                      <td className="mono">{permit.equipmentId}</td>
                      <td>{t(`workType.${permit.workType}`)}</td>
                      <td style={{ maxWidth: 320 }}>{permit.description}</td>
                      <td>{formatDateTime(permit.plannedStart)}</td>
                      <td>
                        <PermitStatusBadge status={permit.status} />
                      </td>
                      <td>
                        <div className="row">
                          {permit.simopsConflicts?.length > 0 && <Badge tone="warning" label="SIMOPS" title={t('permits.simops.title')} />}
                          {permit.gasTests?.length > 0 && permit.gasTests[permit.gasTests.length - 1].result === 'FAIL' && <Badge tone="critical" label={t('permits.gasFail')} />}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </QueryView>
      </Panel>
      <CreatePermitModal open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
