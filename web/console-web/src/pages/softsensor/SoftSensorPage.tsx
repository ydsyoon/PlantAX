import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import { Badge } from '../../components/Badges'
import { EChart } from '../../components/EChart'
import { KpiCard } from '../../components/KpiCard'
import { PageHeader, Panel } from '../../components/Panel'
import { QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatDateTime, formatNumber, formatPercent, formatTime } from '../../lib/format'
import { computeMape, isPredicted } from '../../lib/metrics'

const MAPE_LIMIT = 3

export default function SoftSensorPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()

  const series = useQuery({ queryKey: ['production', 'softsensor', 6], queryFn: () => api.production.softSensor(6), refetchInterval: 15_000 })
  const latest = useQuery({ queryKey: ['production', 'softsensor', 'latest'], queryFn: api.production.softSensorLatest, refetchInterval: 10_000 })
  const prediction = useQuery({ queryKey: ['ai', 'softsensor', 'latest'], queryFn: api.ai.softSensorLatest, refetchInterval: 10_000 })
  const lab = useQuery({ queryKey: ['production', 'lab-results'], queryFn: () => api.production.labResults(20), refetchInterval: 30_000 })

  const mape = latest.data?.mapePct ?? (series.data ? computeMape(series.data) : null)

  const chartOption = useMemo(() => {
    const points = series.data ?? []
    const predicted = points.filter(isPredicted)
    return {
      grid: { left: 52, right: 20, top: 36, bottom: 48 },
      legend: { top: 0, textStyle: { color: palette.textSecondary }, data: [t('softSensor.prediction'), t('softSensor.ciBand'), t('softSensor.lab')] },
      tooltip: {
        ...baseTooltip(palette),
        trigger: 'axis',
        formatter: (params: Array<{ value: [number, number] }>) => {
          const ts = params[0]?.value?.[0]
          const point = predicted.find((candidate) => candidate.ts === ts)
          if (!point) return ''
          const labLine = point.labValue !== null && point.labValue !== undefined ? `<br/>${t('softSensor.lab')}: <b>${formatNumber(point.labValue, 1)} °C</b>` : ''
          return `${formatTime(point.ts)}<br/>${t('softSensor.prediction')}: <b>${formatNumber(point.value, 1)} °C</b><br/>${t('softSensor.ciBand')}: ${formatNumber(point.ciLo, 1)} – ${formatNumber(point.ciHi, 1)}${labLine}`
        },
      },
      xAxis: { type: 'time', ...baseAxis(palette), splitLine: { show: false }, axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => formatTime(value).slice(0, 5) } },
      yAxis: { type: 'value', scale: true, name: '°C', ...baseAxis(palette) },
      dataZoom: [{ type: 'inside' }],
      series: [
        { type: 'line', name: 'ci-base', stack: 'ci', data: predicted.map((point) => [point.ts, point.ciLo]), lineStyle: { opacity: 0 }, showSymbol: false, silent: true, tooltip: { show: false } },
        {
          type: 'line',
          name: t('softSensor.ciBand'),
          stack: 'ci',
          data: predicted.map((point) => [point.ts, point.ciHi - point.ciLo]),
          lineStyle: { opacity: 0 },
          areaStyle: { color: palette.band },
          itemStyle: { color: palette.band },
          showSymbol: false,
          silent: true,
        },
        {
          type: 'line',
          name: t('softSensor.prediction'),
          data: predicted.map((point) => [point.ts, point.value]),
          showSymbol: false,
          lineStyle: { width: 2, color: palette.series[0] },
          itemStyle: { color: palette.series[0] },
        },
        {
          type: 'scatter',
          name: t('softSensor.lab'),
          data: points.filter((point) => point.labValue !== null && point.labValue !== undefined).map((point) => [point.ts, point.labValue]),
          symbolSize: 10,
          itemStyle: { color: palette.series[1], borderColor: palette.surface, borderWidth: 2 },
        },
      ],
    }
  }, [series.data, palette, t])

  const shap = useMemo(() => [...(prediction.data?.shap ?? [])].sort((left, right) => Math.abs(right.value) - Math.abs(left.value)), [prediction.data])
  const shapOption = useMemo(
    () => ({
      grid: { left: 170, right: 48, top: 8, bottom: 28 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (value: number) => `${value > 0 ? '+' : ''}${formatNumber(value, 2)} °C` },
      xAxis: { type: 'value', ...baseAxis(palette), name: '°C' },
      yAxis: { type: 'category', inverse: true, data: shap.map((item) => item.tag), ...baseAxis(palette) },
      series: [
        {
          type: 'bar',
          name: 'SHAP',
          data: shap.map((item) => ({ value: item.value, itemStyle: { color: item.value >= 0 ? palette.series[7] : palette.series[0], borderRadius: item.value >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] } })),
          barMaxWidth: 16,
          label: { show: true, position: 'right', color: palette.text, formatter: ({ value }: { value: number }) => `${value > 0 ? '+' : ''}${formatNumber(value, 2)}` },
        },
      ],
    }),
    [shap, palette],
  )

  const latestData = latest.data
  return (
    <div className="stack">
      <PageHeader title={t('softSensor.title')} description={t('softSensor.description')} code="UI-07" />
      <div className="grid grid-kpi">
        <KpiCard
          label={t('softSensor.currentPrediction')}
          value={formatNumber(latestData?.value ?? prediction.data?.value, 1)}
          unit="°C"
          loading={latest.isPending && prediction.isPending}
          error={latest.isError && prediction.isError}
          foot={latestData ? t('softSensor.ci', { lo: formatNumber(latestData.ciLo, 1), hi: formatNumber(latestData.ciHi, 1) }) : undefined}
        />
        <KpiCard
          label={t('softSensor.latestLab')}
          value={formatNumber(latestData?.labValue, 1)}
          unit="°C"
          loading={latest.isPending}
          error={latest.isError}
          foot={latestData?.labTs ? formatDateTime(latestData.labTs) : undefined}
        />
        <KpiCard label={t('softSensor.error')} value={formatPercent(latestData?.errorPct, 2)} loading={latest.isPending} error={latest.isError} />
        <KpiCard
          label="MAPE"
          value={formatPercent(mape, 2)}
          loading={series.isPending && latest.isPending}
          badge={mape !== null ? <Badge tone={mape > MAPE_LIMIT ? 'critical' : 'good'} label={mape > MAPE_LIMIT ? t('softSensor.retrainNeeded') : t('common.normal')} /> : undefined}
          foot={t('softSensor.mapeLimit', { limit: MAPE_LIMIT })}
        />
      </div>
      <Panel title={t('softSensor.chart')} subtitle={t('softSensor.chartHint')}>
        <QueryView query={series} emptyMessage={t('softSensor.noSeries')}>
          {() => <EChart option={chartOption} height={340} ariaLabel={t('softSensor.chart')} />}
        </QueryView>
      </Panel>
      <div className="grid grid-2">
        <Panel title={t('softSensor.shap')} subtitle={prediction.data?.modelVersion ? t('softSensor.model', { version: prediction.data.modelVersion }) : undefined}>
          <QueryView query={prediction} isEmpty={(data) => !data.shap || data.shap.length === 0}>
            {() => (
              <>
                <EChart option={shapOption} height={Math.max(160, shap.length * 32 + 40)} ariaLabel={t('softSensor.shap')} />
                <div className="legend">
                  <span>
                    <span className="legend-swatch" style={{ background: palette.series[7] }} />
                    {t('softSensor.shapUp')}
                  </span>
                  <span>
                    <span className="legend-swatch" style={{ background: palette.series[0] }} />
                    {t('softSensor.shapDown')}
                  </span>
                </div>
              </>
            )}
          </QueryView>
        </Panel>
        <Panel title={t('softSensor.labResults')} flush>
          <QueryView query={lab}>
            {(rows) => (
              <div className="table-scroll" style={{ maxHeight: 320 }}>
                <table className="data">
                  <caption className="visually-hidden">{t('softSensor.labResults')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('softSensor.sampleId')}</th>
                      <th scope="col">{t('common.time')}</th>
                      <th scope="col" className="num">T95 (°C)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.sampleId}>
                        <td className="mono">{row.sampleId}</td>
                        <td>{formatDateTime(row.sampleTs)}</td>
                        <td className="num">{formatNumber(row.t95, 1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </QueryView>
        </Panel>
      </div>
    </div>
  )
}
