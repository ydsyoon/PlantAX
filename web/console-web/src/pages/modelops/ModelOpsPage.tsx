import { useMemo, type ReactNode } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import { Badge } from '../../components/Badges'
import { EChart } from '../../components/EChart'
import { PageHeader, Panel } from '../../components/Panel'
import { ErrorState, Loading, QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatDateTime, formatNumber, formatTime } from '../../lib/format'
import { computeMape, isPredicted } from '../../lib/metrics'

type ServiceKey = 'anomaly' | 'softsensor' | 'energy' | 'rag' | 'vision'
const SERVICES: ServiceKey[] = ['anomaly', 'softsensor', 'energy', 'rag', 'vision']
const HIGHLIGHT_KEYS = ['model', 'version', 'modelVersion', 'llmProvider', 'llmModel', 'embedModel', 'trainedAt', 'threshold', 'chunks']

function renderValue(value: unknown): ReactNode {
  if (value === null || value === undefined) return '–'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : formatNumber(value, 3)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'string') return /^\d{4}-\d{2}-\d{2}T/.test(value) ? formatDateTime(value) : value
  if (Array.isArray(value)) return value.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(', ')
  return null
}

function StatusDetails({ status }: { status: Record<string, unknown> }) {
  const entries = Object.entries(status)
  const ordered = [...entries.filter(([key]) => HIGHLIGHT_KEYS.includes(key)), ...entries.filter(([key]) => !HIGHLIGHT_KEYS.includes(key))]
  return (
    <dl className="details-list">
      {ordered.map(([key, value]) => {
        const rendered = renderValue(value)
        if (rendered === null && typeof value === 'object' && value) {
          return (
            <div key={key} style={{ display: 'contents' }}>
              <dt>{key}</dt>
              <dd>
                <dl className="details-list small">
                  {Object.entries(value as Record<string, unknown>).map(([innerKey, innerValue]) => (
                    <div key={innerKey} style={{ display: 'contents' }}>
                      <dt>{innerKey}</dt>
                      <dd className="mono">{renderValue(innerValue) ?? JSON.stringify(innerValue)}</dd>
                    </div>
                  ))}
                </dl>
              </dd>
            </div>
          )
        }
        return (
          <div key={key} style={{ display: 'contents' }}>
            <dt>{key}</dt>
            <dd className="mono small">{rendered}</dd>
          </div>
        )
      })}
    </dl>
  )
}

export default function ModelOpsPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const fetchers: Record<ServiceKey, () => Promise<Record<string, unknown>>> = {
    anomaly: async () => ({ ...(await api.ai.anomalyStatus()) }),
    softsensor: api.ai.softSensorStatus,
    energy: api.ai.energyStatus,
    rag: async () => ({ ...(await api.ai.ragStatus()) }),
    vision: api.ai.visionStatus,
  }
  const statuses = useQueries({
    queries: SERVICES.map((service) => ({ queryKey: ['ai', service, 'status'], queryFn: fetchers[service], refetchInterval: 60_000, retry: 0 })),
  })
  const anomalyScores = useQuery({ queryKey: ['ai', 'anomaly', 'scores', 'P-101'], queryFn: () => api.ai.anomalyScores('P-101', 300) })
  const softSensor = useQuery({ queryKey: ['production', 'softsensor', 24], queryFn: () => api.production.softSensor(24) })
  const historianStats = useQuery({ queryKey: ['historian', 'stats'], queryFn: () => api.historian.stats(Date.now() - 3_600_000, Date.now()), retry: 0 })

  const residuals = useMemo(
    () => (softSensor.data ?? []).filter(isPredicted).filter((point) => typeof point.labValue === 'number').map((point) => [point.ts, Number((point.value - (point.labValue as number)).toFixed(2))] as [number, number]),
    [softSensor.data],
  )
  const mape = softSensor.data ? computeMape(softSensor.data) : null
  const residualSigma = useMemo(() => {
    if (residuals.length < 2) return null
    const mean = residuals.reduce((sum, [, value]) => sum + value, 0) / residuals.length
    return Math.sqrt(residuals.reduce((sum, [, value]) => sum + (value - mean) ** 2, 0) / (residuals.length - 1))
  }, [residuals])

  const residualOption = useMemo(
    () => ({
      grid: { left: 48, right: 20, top: 20, bottom: 32 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', valueFormatter: (value: number) => `${formatNumber(value, 2)} °C` },
      xAxis: { type: 'time', ...baseAxis(palette), splitLine: { show: false }, axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => formatTime(value).slice(0, 5) } },
      yAxis: { type: 'value', name: '°C', ...baseAxis(palette) },
      series: [
        {
          type: 'bar',
          name: t('modelOps.residual'),
          data: residuals.map(([ts, value]) => ({ value: [ts, value], itemStyle: { color: Math.abs(value) > 2 * (residualSigma ?? 1) ? palette.critical : palette.series[0] } })),
          barMaxWidth: 10,
          markLine: residualSigma
            ? { silent: true, symbol: 'none', lineStyle: { type: 'dashed', color: palette.textSecondary }, label: { color: palette.textSecondary, formatter: '±2σ' }, data: [{ yAxis: 2 * residualSigma }, { yAxis: -2 * residualSigma }] }
            : undefined,
        },
      ],
    }),
    [residuals, residualSigma, palette, t],
  )

  const scoreDistributionOption = useMemo(() => {
    const bins = Array.from({ length: 10 }, () => 0)
    for (const score of anomalyScores.data ?? []) bins[Math.min(9, Math.max(0, Math.floor(score.score * 10)))] += 1
    return {
      grid: { left: 40, right: 16, top: 16, bottom: 32 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'category', data: bins.map((_, index) => `${(index / 10).toFixed(1)}`), ...baseAxis(palette), name: t('assets.score') },
      yAxis: { type: 'value', minInterval: 1, ...baseAxis(palette) },
      series: [{ type: 'bar', name: t('modelOps.samples'), data: bins.map((count, index) => ({ value: count, itemStyle: { color: index >= 6 ? palette.series[1] : palette.series[0], borderRadius: [4, 4, 0, 0] } })), barMaxWidth: 26 }],
    }
  }, [anomalyScores.data, palette, t])

  return (
    <div className="stack">
      <PageHeader title={t('modelOps.title')} description={t('modelOps.description')} code="UI-11" />
      <div className="grid grid-3">
        {SERVICES.map((service, index) => {
          const query = statuses[index]
          return (
            <Panel
              key={service}
              title={t(`modelOps.services.${service}`)}
              subtitle={`/api/ai/${service}/status`}
              actions={query.isSuccess ? <Badge tone="good" label={t('modelOps.up')} /> : query.isError ? <Badge tone="critical" label={t('modelOps.down')} /> : undefined}
            >
              {query.isPending ? (
                <Loading />
              ) : query.isError ? (
                <ErrorState error={query.error} compact onRetry={() => void query.refetch()} />
              ) : (
                <StatusDetails status={query.data ?? {}} />
              )}
            </Panel>
          )
        })}
        <Panel title={t('modelOps.pipeline')} subtitle="/api/historian/stats">
          <QueryView query={historianStats}>
            {(stats) => (
              <dl className="details-list">
                <dt>{t('modelOps.rows')}</dt>
                <dd className="num">{stats.rows.toLocaleString()}</dd>
                <dt>{t('modelOps.tags')}</dt>
                <dd className="num">{stats.tags}</dd>
                <dt>{t('modelOps.gaps')}</dt>
                <dd>
                  <Badge tone={stats.gapsOver5s > 0 ? 'warning' : 'good'} label={String(stats.gapsOver5s)} />
                </dd>
                <dt>{t('modelOps.range')}</dt>
                <dd className="small">
                  {formatDateTime(stats.firstTs)} – {formatDateTime(stats.lastTs)}
                </dd>
              </dl>
            )}
          </QueryView>
        </Panel>
      </div>
      <div className="grid grid-2">
        <Panel
          title={t('modelOps.driftSoftSensor')}
          subtitle={t('modelOps.driftSoftSensorHint')}
          actions={mape !== null ? <Badge tone={mape > 3 ? 'critical' : 'good'} label={`MAPE ${formatNumber(mape, 2)}%`} /> : undefined}
        >
          <QueryView query={softSensor} isEmpty={() => residuals.length === 0} emptyMessage={t('modelOps.noResiduals')}>
            {() => <EChart option={residualOption} height={240} ariaLabel={t('modelOps.driftSoftSensor')} />}
          </QueryView>
        </Panel>
        <Panel title={t('modelOps.driftAnomaly')} subtitle={t('modelOps.driftAnomalyHint')}>
          <QueryView query={anomalyScores}>{() => <EChart option={scoreDistributionOption} height={240} ariaLabel={t('modelOps.driftAnomaly')} />}</QueryView>
        </Panel>
      </div>
    </div>
  )
}
