import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { ProductKey } from '../../api/types'
import { Badge, SeverityBadge } from '../../components/Badges'
import { EChart } from '../../components/EChart'
import { EventTimeline } from '../../components/EventTimeline'
import { KpiCard } from '../../components/KpiCard'
import { PageHeader, Panel } from '../../components/Panel'
import { Sparkline } from '../../components/Sparkline'
import { QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatInteger, formatKrw, formatNumber, formatPercent } from '../../lib/format'
import { findTagMeta, isOutOfRange } from '../../lib/tagCatalog'
import { useLive, useTagHistory, useTagValue } from '../../live/liveContext'

const PRODUCTS: ProductKey[] = ['LPG', 'NAPHTHA', 'KEROSENE', 'DIESEL', 'RESIDUE']
const LIVE_TILES = ['C-101.FEED_FLOW', 'H-101.OUTLET_TEMP', 'H-101.O2', 'C-101.TOP_TEMP', 'P-101.VIB', 'P-101.BRG_TEMP']

function LiveTile({ tag }: { tag: string }) {
  const { t } = useTranslation()
  const value = useTagValue(tag)
  const history = useTagHistory(tag)
  const meta = findTagMeta(tag)
  const out = isOutOfRange(value, meta)
  return (
    <div className="panel kpi" role="group" aria-label={tag}>
      <div className="kpi-label">
        <span className="mono">{tag}</span>
        {out && <Badge tone="critical" label={t('common.outOfRange')} />}
      </div>
      <div className="row-between" style={{ alignItems: 'flex-end' }}>
        <div className="kpi-value num" style={{ fontSize: 22 }}>
          {formatNumber(value, 2)}
          <span className="kpi-unit">{meta?.unit}</span>
        </div>
        <Sparkline points={history.slice(-120)} label={t('overview.trendOf', { tag })} color={out ? 'var(--status-critical)' : 'var(--series-1)'} />
      </div>
      <div className="kpi-foot">
        {meta?.lo !== null && meta?.hi !== null ? t('overview.normalRange', { lo: meta?.lo, hi: meta?.hi }) : ' '}
      </div>
    </div>
  )
}

export default function OverviewPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const events = useLive((state) => state.events)

  const kpi = useQuery({ queryKey: ['production', 'kpi-today'], queryFn: api.production.kpiToday, refetchInterval: 30_000 })
  const energy = useQuery({ queryKey: ['ai', 'energy', 'recommendation'], queryFn: api.ai.energyRecommendation, refetchInterval: 30_000 })
  const gasAlarms = useQuery({ queryKey: ['she', 'gas-alarms', true], queryFn: () => api.she.gasAlarms(true), refetchInterval: 10_000 })
  const ppe = useQuery({ queryKey: ['she', 'ppe', 24], queryFn: () => api.she.ppeViolations(24), refetchInterval: 30_000 })
  const permits = useQuery({ queryKey: ['she', 'permits', 'all'], queryFn: () => api.she.permits() })
  const workOrders = useQuery({ queryKey: ['asset', 'work-orders', 'all'], queryFn: () => api.asset.workOrders() })
  const equipment = useQuery({ queryKey: ['asset', 'equipment'], queryFn: api.asset.equipment, refetchInterval: 15_000 })

  const activePermits = permits.data?.filter((permit) => ['APPROVED', 'IN_PROGRESS'].includes(permit.status)).length
  const pendingPermits = permits.data?.filter((permit) => ['GAS_TEST_PENDING', 'LOTO_PENDING', 'APPROVAL_PENDING', 'REQUESTED', 'RISK_ASSESSED'].includes(permit.status)).length
  const openWorkOrders = workOrders.data?.filter((wo) => !['COMPLETED', 'EVALUATED', 'CANCELLED', 'REJECTED'].includes(wo.status)).length
  const unackedAlarms = gasAlarms.data?.filter((alarm) => !alarm.acknowledged).length

  const yieldOption = useMemo(() => {
    const data = kpi.data
    if (!data) return null
    return {
      grid: { left: 80, right: 40, top: 10, bottom: 24 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value: number) => `${formatNumber(value, 1)}%` },
      xAxis: { type: 'value', ...baseAxis(palette), axisLabel: { ...baseAxis(palette).axisLabel, formatter: '{value}%' } },
      yAxis: { type: 'category', data: PRODUCTS.map((key) => t(`products.${key}`)), ...baseAxis(palette), inverse: true },
      series: [
        {
          type: 'bar',
          name: t('overview.yield'),
          data: PRODUCTS.map((key) => data.yieldPct?.[key] ?? 0),
          itemStyle: { color: palette.series[0], borderRadius: [0, 4, 4, 0] },
          barMaxWidth: 18,
          label: { show: true, position: 'right', color: palette.text, formatter: ({ value }: { value: number }) => `${formatNumber(value, 1)}%` },
        },
      ],
    }
  }, [kpi.data, palette, t])

  return (
    <div className="stack">
      <PageHeader title={t('overview.title')} description={t('overview.description')} code="UI-01" />

      <div className="grid grid-kpi">
        <KpiCard
          label={t('overview.kpi.crudeFeed')}
          value={formatInteger(kpi.data?.crudeFeedT)}
          unit="t"
          loading={kpi.isPending}
          error={kpi.isError}
          foot={kpi.data ? t('overview.kpi.date', { date: kpi.data.date }) : kpi.isError ? t('common.serviceUnavailable') : undefined}
        />
        <KpiCard
          label={t('overview.kpi.naphthaYield')}
          value={formatPercent(kpi.data?.yieldPct?.NAPHTHA)}
          loading={kpi.isPending}
          error={kpi.isError}
          foot={kpi.data ? t('overview.kpi.dieselYield', { value: formatPercent(kpi.data.yieldPct?.DIESEL) }) : undefined}
        />
        <KpiCard
          label={t('overview.kpi.massBalance')}
          value={formatPercent(kpi.data?.massBalance?.imbalancePct, 2)}
          loading={kpi.isPending}
          error={kpi.isError}
          badge={kpi.data ? <Badge tone={kpi.data.massBalance?.alarm ? 'critical' : 'good'} label={kpi.data.massBalance?.alarm ? t('overview.kpi.imbalanceAlarm') : t('common.normal')} /> : undefined}
          foot={kpi.data ? t('overview.kpi.massBalanceFoot', { inT: formatInteger(kpi.data.massBalance?.inT), outT: formatInteger(kpi.data.massBalance?.outT) }) : undefined}
        />
        <KpiCard
          label={t('overview.kpi.fuel')}
          value={formatNumber(kpi.data?.energy?.fuelT, 1)}
          unit="t"
          loading={kpi.isPending}
          error={kpi.isError}
          foot={kpi.data ? t('overview.kpi.fuelIntensity', { value: formatNumber(kpi.data.energy?.fuelIntensity, 2) }) : undefined}
        />
        <KpiCard
          label={t('overview.kpi.energySaving')}
          value={formatKrw(energy.data?.savings?.krwPerDay)}
          loading={energy.isPending}
          error={energy.isError}
          foot={energy.data ? t('overview.kpi.energySavingFoot', { fuel: formatPercent(energy.data.savings.fuelPct), co2: formatNumber(energy.data.savings.co2Tpd, 1) }) : undefined}
        />
        <KpiCard
          label={t('overview.kpi.gasAlarms')}
          value={formatInteger(gasAlarms.data?.length)}
          loading={gasAlarms.isPending}
          error={gasAlarms.isError}
          badge={gasAlarms.data && gasAlarms.data.length > 0 ? <Badge tone="critical" label={t('overview.kpi.unacked', { count: unackedAlarms ?? 0 })} /> : undefined}
          foot={<Link to="/gas-ppe">{t('overview.kpi.goGas')}</Link>}
        />
        <KpiCard
          label={t('overview.kpi.ppe24h')}
          value={formatInteger(ppe.data?.length)}
          loading={ppe.isPending}
          error={ppe.isError}
          foot={<Link to="/gas-ppe">{t('overview.kpi.goPpe')}</Link>}
        />
        <KpiCard
          label={t('overview.kpi.permits')}
          value={formatInteger(activePermits)}
          loading={permits.isPending}
          error={permits.isError}
          foot={permits.data ? t('overview.kpi.permitsPending', { count: pendingPermits ?? 0 }) : undefined}
        />
        <KpiCard
          label={t('overview.kpi.workOrders')}
          value={formatInteger(openWorkOrders)}
          loading={workOrders.isPending}
          error={workOrders.isError}
          foot={<Link to="/work-orders">{t('overview.kpi.goWorkOrders')}</Link>}
        />
      </div>

      <div className="grid grid-3">
        {LIVE_TILES.map((tag) => (
          <LiveTile key={tag} tag={tag} />
        ))}
      </div>

      <div className="grid grid-main-side">
        <Panel title={t('overview.timeline')} subtitle={t('overview.timelineHint')} flush>
          <div style={{ maxHeight: 460, overflowY: 'auto' }}>
            <EventTimeline events={events} />
          </div>
        </Panel>
        <div className="stack">
          <Panel title={t('overview.yieldTitle')} subtitle={t('overview.yieldHint')}>
            <QueryView query={kpi}>
              {() => (yieldOption ? <EChart option={yieldOption} height={200} ariaLabel={t('overview.yieldTitle')} /> : null)}
            </QueryView>
          </Panel>
          <Panel title={t('overview.equipmentHealth')} actions={<Link to="/assets" className="small">{t('common.viewAll')}</Link>} flush>
            <QueryView query={equipment}>
              {(items) => (
                <table className="data">
                  <caption className="visually-hidden">{t('overview.equipmentHealth')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('common.equipment')}</th>
                      <th scope="col" className="num">{t('assets.score')}</th>
                      <th scope="col">{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <span className="mono">{item.id}</span> <span className="muted small">{item.name}</span>
                        </td>
                        <td className="num">{formatNumber(item.health?.score, 2)}</td>
                        <td>
                          <SeverityBadge severity={item.health?.severity ?? 'NORMAL'} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </QueryView>
          </Panel>
        </div>
      </div>
    </div>
  )
}
