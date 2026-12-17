import { useMemo, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { useApi } from '../../api/apiContext'
import type { AnomalyEvent, Equipment, TagContribution } from '../../api/types'
import { SeverityBadge } from '../../components/Badges'
import { EChart } from '../../components/EChart'
import { PageHeader, Panel } from '../../components/Panel'
import { EmptyState, ErrorState, Loading, QueryView } from '../../components/StatusViews'
import { useCan } from '../../auth/authContext'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatDateTime, formatNumber, formatTime } from '../../lib/format'
import { useNow } from '../../lib/useNow'
import { CreateWorkOrderModal } from './CreateWorkOrderModal'

const MONITORED = ['P-101', 'H-101', 'C-101']
const HEATMAP_HOURS = 24

function hourBucket(ts: number): number {
  return Math.floor(ts / 3_600_000) * 3_600_000
}

export default function AssetHealthPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const canWrite = useCan('write')
  const [searchParams] = useSearchParams()
  const [selectedId, setSelectedId] = useState<string>(() => searchParams.get('equipment') ?? 'P-101')
  const [woTarget, setWoTarget] = useState<Equipment | null>(null)
  const nowMs = useNow(60_000)

  const equipment = useQuery({ queryKey: ['asset', 'equipment'], queryFn: api.asset.equipment, refetchInterval: 15_000 })
  const latestScores = useQuery({ queryKey: ['ai', 'anomaly', 'latest'], queryFn: api.ai.anomalyLatest, refetchInterval: 10_000 })
  const scoreHistory = useQuery({
    queryKey: ['ai', 'anomaly', 'scores', selectedId],
    queryFn: () => api.ai.anomalyScores(selectedId, 300),
    refetchInterval: 15_000,
  })
  const anomalyHistories = useQueries({
    queries: MONITORED.map((id) => ({
      queryKey: ['asset', 'anomalies', id, HEATMAP_HOURS],
      queryFn: () => api.asset.anomalies(id, HEATMAP_HOURS),
      refetchInterval: 30_000,
    })),
  })

  const selected = equipment.data?.find((item) => item.id === selectedId) ?? null
  const latestForSelected = latestScores.data?.find((score) => score.equipmentId === selectedId)
  const contributions: TagContribution[] = useMemo(() => {
    if (latestForSelected?.contributions?.length) return latestForSelected.contributions
    const history = anomalyHistories[MONITORED.indexOf(selectedId)]?.data as AnomalyEvent[] | undefined
    return history?.[history.length - 1]?.contributions ?? []
  }, [latestForSelected, anomalyHistories, selectedId])
  const sortedContributions = useMemo(() => [...contributions].sort((left, right) => right.value - left.value), [contributions])

  const heatmapOption = useMemo(() => {
    const now = hourBucket(nowMs)
    const hours = Array.from({ length: HEATMAP_HOURS }, (_, index) => now - (HEATMAP_HOURS - 1 - index) * 3_600_000)
    const cells: Array<[number, number, number]> = []
    MONITORED.forEach((_, row) => {
      const events = (anomalyHistories[row]?.data as AnomalyEvent[] | undefined) ?? []
      const maxByHour = new Map<number, number>()
      for (const event of events) {
        const bucket = hourBucket(event.ts)
        maxByHour.set(bucket, Math.max(maxByHour.get(bucket) ?? 0, event.score))
      }
      hours.forEach((hour, column) => {
        const value = maxByHour.get(hour)
        if (value !== undefined) cells.push([column, row, Number(value.toFixed(2))])
      })
    })
    return {
      grid: { left: 64, right: 16, top: 10, bottom: 56 },
      tooltip: {
        ...baseTooltip(palette),
        formatter: (params: { value: [number, number, number] }) =>
          `${MONITORED[params.value[1]]} · ${formatDateTime(hours[params.value[0]])}<br/>${t('assets.score')}: <b>${formatNumber(params.value[2], 2)}</b>`,
      },
      xAxis: { type: 'category', data: hours.map((hour) => formatTime(hour).slice(0, 5)), ...baseAxis(palette), splitArea: { show: false } },
      yAxis: { type: 'category', data: MONITORED, ...baseAxis(palette) },
      visualMap: {
        min: 0,
        max: 1,
        calculable: false,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemHeight: 120,
        itemWidth: 10,
        textStyle: { color: palette.textSecondary },
        inRange: { color: palette.sequential.slice(1) },
      },
      series: [{ type: 'heatmap', data: cells, itemStyle: { borderColor: palette.surface, borderWidth: 2, borderRadius: 3 } }],
    }
  }, [anomalyHistories, palette, t, nowMs])

  const trendOption = useMemo(() => {
    const points = (scoreHistory.data ?? []).map((score) => [score.ts, score.score])
    const threshold = latestForSelected?.threshold ?? scoreHistory.data?.find((score) => score.threshold !== undefined)?.threshold ?? 0.6
    return {
      grid: { left: 44, right: 64, top: 16, bottom: 28 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', valueFormatter: (value: number) => formatNumber(value, 3) },
      xAxis: { type: 'time', ...baseAxis(palette), splitLine: { show: false }, axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => formatTime(value).slice(0, 5) } },
      yAxis: { type: 'value', min: 0, max: 1, ...baseAxis(palette) },
      series: [
        {
          type: 'line',
          name: t('assets.score'),
          data: points,
          showSymbol: false,
          lineStyle: { width: 2, color: palette.series[0] },
          itemStyle: { color: palette.series[0] },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { color: palette.critical, type: 'dashed' },
            label: { color: palette.textSecondary, formatter: `${t('assets.threshold')} {c}` },
            data: [{ yAxis: threshold }],
          },
        },
      ],
    }
  }, [scoreHistory.data, latestForSelected, palette, t])

  const contributionOption = useMemo(
    () => ({
      grid: { left: 120, right: 48, top: 8, bottom: 24 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value: number) => `${formatNumber(value * 100, 1)}%` },
      xAxis: { type: 'value', max: 1, ...baseAxis(palette), axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => `${Math.round(value * 100)}%` } },
      yAxis: { type: 'category', inverse: true, data: sortedContributions.map((item) => item.tag), ...baseAxis(palette) },
      series: [
        {
          type: 'bar',
          name: t('assets.contribution'),
          data: sortedContributions.map((item) => item.value),
          barMaxWidth: 16,
          itemStyle: { color: palette.series[1], borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: 'right', color: palette.text, formatter: ({ value }: { value: number }) => `${formatNumber(value * 100, 0)}%` },
        },
      ],
    }),
    [sortedContributions, palette, t],
  )

  const heatmapLoading = anomalyHistories.some((query) => query.isPending)
  const heatmapError = anomalyHistories.find((query) => query.isError)?.error
  const severity = latestForSelected?.severity ?? selected?.health?.severity
  const rulHours = latestForSelected?.rulHours ?? selected?.health?.rulHours ?? null

  return (
    <div className="stack">
      <PageHeader title={t('assets.title')} description={t('assets.description')} code="UI-03" />
      <div className="grid grid-main-side">
        <Panel title={t('assets.equipmentList')} flush>
          <QueryView query={equipment}>
            {(items) => (
              <div className="table-scroll">
                <table className="data">
                  <caption className="visually-hidden">{t('assets.equipmentList')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">{t('assets.name')}</th>
                      <th scope="col">{t('assets.class')}</th>
                      <th scope="col">{t('assets.criticality')}</th>
                      <th scope="col">{t('common.status')}</th>
                      <th scope="col" className="num">{t('assets.score')}</th>
                      <th scope="col">{t('assets.severity')}</th>
                      <th scope="col" className="num">RUL (h)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id} className={item.id === selectedId ? 'selected' : undefined}>
                        <td>
                          <button type="button" className="btn btn-ghost btn-sm mono" aria-pressed={item.id === selectedId} onClick={() => setSelectedId(item.id)}>
                            {item.id}
                          </button>
                        </td>
                        <td>{item.name}</td>
                        <td className="mono">{item.iso14224Class}</td>
                        <td>{item.criticality}</td>
                        <td>{t(`equipmentStatus.${item.status}`, { defaultValue: item.status })}</td>
                        <td className="num">{formatNumber(item.health?.score, 2)}</td>
                        <td>{item.health ? <SeverityBadge severity={item.health.severity} /> : <span className="muted">–</span>}</td>
                        <td className="num">{formatNumber(item.health?.rulHours, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </QueryView>
        </Panel>
        <Panel
          title={t('assets.selected', { id: selectedId })}
          subtitle={selected?.name}
          actions={
            canWrite && selected ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setWoTarget(selected)}>
                {t('assets.createWo')}
              </button>
            ) : undefined
          }
        >
          <div className="grid grid-2" style={{ gap: 12 }}>
            <div>
              <div className="small secondary">{t('assets.currentSeverity')}</div>
              <div style={{ marginTop: 6 }}>
                <SeverityBadge severity={severity ?? null} />
              </div>
              <div className="small secondary" style={{ marginTop: 12 }}>
                {t('assets.score')}
              </div>
              <div className="big-number num">{formatNumber(latestForSelected?.score ?? selected?.health?.score, 2)}</div>
            </div>
            <div>
              <div className="small secondary">{t('assets.rul')}</div>
              <div className="big-number num" style={{ color: rulHours !== null && rulHours < 12 ? 'var(--status-critical-text)' : undefined }}>
                {formatNumber(rulHours, 1)}
                <span className="kpi-unit">{t('assets.simHours')}</span>
              </div>
              <div className="small muted">{t('assets.rulHint')}</div>
            </div>
          </div>
          <h3 className="small secondary" style={{ margin: '16px 0 6px' }}>
            {t('assets.contributions')}
          </h3>
          {latestScores.isPending ? (
            <Loading />
          ) : sortedContributions.length === 0 ? (
            latestScores.isError ? <ErrorState error={latestScores.error} compact onRetry={() => void latestScores.refetch()} /> : <EmptyState message={t('assets.noContributions')} />
          ) : (
            <EChart option={contributionOption} height={Math.max(110, sortedContributions.length * 34 + 32)} ariaLabel={t('assets.contributions')} />
          )}
        </Panel>
      </div>

      <div className="grid grid-2">
        <Panel title={t('assets.heatmap')} subtitle={t('assets.heatmapHint')}>
          {heatmapLoading ? (
            <Loading />
          ) : heatmapError ? (
            <ErrorState error={heatmapError} onRetry={() => anomalyHistories.forEach((query) => void query.refetch())} />
          ) : (
            <EChart
              option={heatmapOption}
              height={230}
              ariaLabel={t('assets.heatmap')}
              onClick={(params) => {
                const value = params.data as [number, number, number] | undefined
                if (value) setSelectedId(MONITORED[value[1]])
              }}
            />
          )}
        </Panel>
        <Panel title={t('assets.scoreTrend', { id: selectedId })}>
          <QueryView query={scoreHistory} emptyMessage={t('assets.noScores')}>
            {() => <EChart option={trendOption} height={230} ariaLabel={t('assets.scoreTrend', { id: selectedId })} />}
          </QueryView>
        </Panel>
      </div>

      <CreateWorkOrderModal equipment={woTarget} severity={severity} topContributor={sortedContributions[0]?.tag} onClose={() => setWoTarget(null)} />
    </div>
  )
}
