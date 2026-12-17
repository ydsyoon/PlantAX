import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { WorkOrder, WorkOrderAction, WorkOrderStatus } from '../../api/types'
import { useAuth } from '../../auth/authContext'
import { hasCapability } from '../../auth/roles'
import { PriorityBadge, WorkOrderStatusBadge } from '../../components/Badges'
import { EChart } from '../../components/EChart'
import { PageHeader, Panel } from '../../components/Panel'
import { ApiErrorAlert, EmptyState, QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatDateTime, formatNumber } from '../../lib/format'
import { WORK_ORDER_BOARD, WORK_ORDER_TERMINAL, workOrderActions } from '../../lib/workflow'

function WorkOrderDetail({ woNo }: { woNo: string }) {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const { roles } = useAuth()
  const [comment, setComment] = useState('')
  const detail = useQuery({ queryKey: ['asset', 'work-order', woNo], queryFn: () => api.asset.workOrder(woNo) })
  const transition = useMutation({
    mutationFn: (action: WorkOrderAction) => api.asset.transitionWorkOrder(woNo, { action, comment: comment || undefined }),
    onSuccess: () => {
      setComment('')
      void queryClient.invalidateQueries({ queryKey: ['asset'] })
    },
  })

  return (
    <QueryView query={detail}>
      {(wo) => {
        const actions = workOrderActions(wo.status, wo.allowedActions).filter(
          (action) => action !== 'APPROVE' || hasCapability(roles, 'workOrder.approve'),
        )
        const approveHidden = workOrderActions(wo.status, wo.allowedActions).includes('APPROVE') && !hasCapability(roles, 'workOrder.approve')
        return (
          <div className="stack" style={{ gap: 12 }}>
            <div className="row">
              <WorkOrderStatusBadge status={wo.status} />
              <PriorityBadge priority={wo.priority} />
              <span className="badge">{t(`woType.${wo.type}`)}</span>
            </div>
            <dl className="details-list">
              <dt>{t('workOrders.fields.title')}</dt>
              <dd>{wo.title}</dd>
              <dt>{t('common.equipment')}</dt>
              <dd className="mono">{wo.equipmentId}</dd>
              <dt>{t('workOrders.fields.description')}</dt>
              <dd>{wo.description || '–'}</dd>
              <dt>{t('workOrders.fields.createdAt')}</dt>
              <dd>
                {formatDateTime(wo.createdAt)} {wo.createdBy && <span className="muted">· {wo.createdBy}</span>}
              </dd>
            </dl>
            {actions.length > 0 && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="field">
                  <label htmlFor="wo-comment">{t('workOrders.comment')}</label>
                  <input id="wo-comment" value={comment} onChange={(event) => setComment(event.target.value)} />
                </div>
                <div className="row">
                  {actions.map((action) => (
                    <button
                      key={action}
                      type="button"
                      className={`btn btn-sm ${action === 'REJECT' || action === 'CANCEL' ? 'btn-danger' : 'btn-primary'}`}
                      disabled={transition.isPending}
                      onClick={() => transition.mutate(action)}
                    >
                      {t(`woAction.${action}`)}
                    </button>
                  ))}
                </div>
                {approveHidden && <div className="small muted">{t('workOrders.approveRoleHint')}</div>}
              </div>
            )}
            {transition.isError && <ApiErrorAlert error={transition.error} />}
            <div>
              <h3 className="small secondary" style={{ margin: '4px 0 6px' }}>
                {t('common.history')}
              </h3>
              {wo.history && wo.history.length > 0 ? (
                <ol className="timeline">
                  {wo.history.map((entry, index) => (
                    <li key={`${entry.at}-${index}`} style={{ gridTemplateColumns: '92px minmax(0,1fr)', padding: '6px 0' }}>
                      <time>{formatDateTime(entry.at)}</time>
                      <span>
                        {entry.from ? `${t(`woStatus.${entry.from}`, { defaultValue: entry.from })} → ` : ''}
                        <strong>{t(`woStatus.${entry.to}`, { defaultValue: entry.to })}</strong>
                        <span className="muted"> · {entry.by}</span>
                        {entry.comment && <div className="small secondary">{entry.comment}</div>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState message={t('common.noHistory')} />
              )}
            </div>
          </div>
        )
      }}
    </QueryView>
  )
}

export default function WorkOrdersPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const [selected, setSelected] = useState<string | null>(null)
  const workOrders = useQuery({ queryKey: ['asset', 'work-orders', 'all'], queryFn: () => api.asset.workOrders(), refetchInterval: 20_000 })
  const reliability = useQuery({ queryKey: ['asset', 'reliability'], queryFn: api.asset.reliability })
  const pareto = useQuery({ queryKey: ['asset', 'pareto'], queryFn: api.asset.failureModePareto })

  const columns = useMemo(() => {
    const groups = new Map<WorkOrderStatus | 'CLOSED', WorkOrder[]>()
    for (const status of WORK_ORDER_BOARD) groups.set(status, [])
    groups.set('CLOSED', [])
    for (const wo of workOrders.data ?? []) {
      const key = WORK_ORDER_TERMINAL.includes(wo.status) ? 'CLOSED' : wo.status
      groups.get(key)?.push(wo)
    }
    return groups
  }, [workOrders.data])

  const paretoOption = useMemo(() => {
    const sorted = [...(pareto.data ?? [])].sort((left, right) => right.count - left.count)
    const total = sorted.reduce((sum, item) => sum + item.count, 0) || 1
    const cumulative = sorted.map((_, index) => (sorted.slice(0, index + 1).reduce((sum, item) => sum + item.count, 0) / total) * 100)
    return {
      grid: { left: 40, right: 16, top: 28, bottom: 64 },
      tooltip: {
        ...baseTooltip(palette),
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: Array<{ dataIndex: number }>) => {
          const index = params[0]?.dataIndex ?? 0
          const item = sorted[index]
          return item ? `${t(`failureMode.${item.mode}`, { defaultValue: item.mode })}<br/>${t('workOrders.count')}: <b>${item.count}</b><br/>${t('workOrders.cumulative')}: ${formatNumber(cumulative[index], 0)}%` : ''
        },
      },
      xAxis: {
        type: 'category',
        data: sorted.map((item) => t(`failureMode.${item.mode}`, { defaultValue: item.mode })),
        ...baseAxis(palette),
        axisLabel: { ...baseAxis(palette).axisLabel, interval: 0, rotate: 30 },
      },
      yAxis: { type: 'value', ...baseAxis(palette), minInterval: 1 },
      series: [
        {
          type: 'bar',
          name: t('workOrders.count'),
          data: sorted.map((item, index) => ({ value: item.count, itemStyle: { color: cumulative[index] - (item.count / total) * 100 < 80 ? palette.series[1] : palette.series[0] } })),
          barMaxWidth: 36,
          itemStyle: { borderRadius: [4, 4, 0, 0] },
          label: {
            show: true,
            position: 'top',
            color: palette.textSecondary,
            fontSize: 11,
            formatter: ({ dataIndex }: { dataIndex: number }) => `${formatNumber(cumulative[dataIndex], 0)}%`,
          },
        },
      ],
    }
  }, [pareto.data, palette, t])

  return (
    <div className="stack">
      <PageHeader title={t('workOrders.title')} description={t('workOrders.description')} code="UI-04" />
      <div className="grid grid-main-side">
        <Panel title={t('workOrders.board')} flush>
          <div style={{ padding: 12 }}>
            <QueryView query={workOrders} emptyMessage={t('workOrders.none')}>
              {() => (
                <div className="kanban" aria-label={t('workOrders.board')}>
                  {[...columns.entries()].map(([status, items]) => (
                    <section className="kanban-col" key={status} aria-labelledby={`col-${status}`}>
                      <h3 id={`col-${status}`}>
                        <span>{status === 'CLOSED' ? t('workOrders.closedColumn') : t(`woStatus.${status}`)}</span>
                        <span className="num">{items.length}</span>
                      </h3>
                      <ul className="kanban-list">
                        {items.map((wo) => (
                          <li key={wo.woNo}>
                            <button type="button" className="card-button" aria-current={selected === wo.woNo} onClick={() => setSelected(wo.woNo)}>
                              <span className="row-between">
                                <span className="mono small">{wo.woNo}</span>
                                <PriorityBadge priority={wo.priority} />
                              </span>
                              <span style={{ fontWeight: 600 }}>{wo.title}</span>
                              <span className="row small muted">
                                <span className="mono">{wo.equipmentId}</span>
                                <span>· {t(`woType.${wo.type}`)}</span>
                                {status === 'CLOSED' && <WorkOrderStatusBadge status={wo.status} />}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </QueryView>
          </div>
        </Panel>
        <Panel title={selected ? selected : t('workOrders.detail')}>
          {selected ? <WorkOrderDetail key={selected} woNo={selected} /> : <EmptyState message={t('workOrders.selectHint')} />}
        </Panel>
      </div>
      <div className="grid grid-2">
        <Panel title={t('workOrders.reliability')} subtitle={t('workOrders.reliabilityHint')} flush>
          <QueryView query={reliability}>
            {(rows) => (
              <table className="data">
                <caption className="visually-hidden">{t('workOrders.reliability')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('common.equipment')}</th>
                    <th scope="col" className="num">MTBF (h)</th>
                    <th scope="col" className="num">MTTR (h)</th>
                    <th scope="col" className="num">{t('workOrders.availability')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.equipmentId}>
                      <td className="mono">{row.equipmentId}</td>
                      <td className="num">{formatNumber(row.mtbfH, 0)}</td>
                      <td className="num">{formatNumber(row.mttrH, 1)}</td>
                      <td className="num">{formatNumber(row.availabilityPct, 2)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </QueryView>
        </Panel>
        <Panel title={t('workOrders.pareto')} subtitle={t('workOrders.paretoHint')}>
          <QueryView query={pareto}>{() => <EChart option={paretoOption} height={260} ariaLabel={t('workOrders.pareto')} />}</QueryView>
        </Panel>
      </div>
    </div>
  )
}
