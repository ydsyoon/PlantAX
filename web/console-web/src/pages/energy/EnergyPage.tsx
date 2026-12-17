import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { EnergyOperatingPoint, EnergyOptimizeRequest, EnergyRecommendation } from '../../api/types'
import { useCan } from '../../auth/authContext'
import { EChart } from '../../components/EChart'
import { PageHeader, Panel } from '../../components/Panel'
import { ApiErrorAlert, ErrorState, Loading, QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatKrw, formatNumber, formatPercent } from '../../lib/format'
import { heaterEfficiency } from '../../lib/metrics'
import { useTagValue } from '../../live/liveContext'

function useDebounced<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const handle = window.setTimeout(() => setDebounced(value), delayMs)
    return () => window.clearTimeout(handle)
  }, [value, delayMs])
  return debounced
}

function ComparisonTable({ current, recommended }: { current: EnergyOperatingPoint; recommended: EnergyOperatingPoint }) {
  const { t } = useTranslation()
  const rows: Array<{ key: string; label: string; current?: number; recommended?: number; digits: number; unit: string }> = [
    { key: 'o2', label: t('energy.o2'), current: current.o2, recommended: recommended.o2, digits: 2, unit: '%' },
    { key: 'fuel', label: t('energy.fuel'), current: current.fuelTph, recommended: recommended.fuelTph, digits: 2, unit: 't/h' },
    { key: 'eff', label: t('energy.efficiency'), current: current.efficiencyPct, recommended: recommended.efficiencyPct, digits: 1, unit: '%' },
    { key: 'flue', label: t('energy.flueTemp'), current: current.flueTemp, recommended: recommended.flueTemp, digits: 0, unit: '°C' },
    { key: 'co', label: t('energy.co'), current: current.coPpm, recommended: recommended.coPpm, digits: 0, unit: 'ppm' },
  ]
  return (
    <table className="data">
      <caption className="visually-hidden">{t('energy.comparison')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('energy.variable')}</th>
          <th scope="col" className="num">{t('energy.current')}</th>
          <th scope="col" className="num">{t('energy.recommended')}</th>
          <th scope="col" className="num">Δ</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const delta = row.current !== undefined && row.recommended !== undefined ? row.recommended - row.current : undefined
          return (
            <tr key={row.key}>
              <th scope="row" style={{ fontWeight: 500, background: 'transparent', color: 'var(--text-primary)', fontSize: 13 }}>
                {row.label}
              </th>
              <td className="num">
                {formatNumber(row.current, row.digits)} <span className="muted small">{row.unit}</span>
              </td>
              <td className="num" style={{ fontWeight: 700 }}>
                {formatNumber(row.recommended, row.digits)} <span className="muted small">{row.unit}</span>
              </td>
              <td className="num secondary">{delta === undefined ? '–' : `${delta > 0 ? '+' : ''}${formatNumber(delta, row.digits)}`}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function SavingsSummary({ data }: { data: EnergyRecommendation }) {
  const { t } = useTranslation()
  return (
    <div className="grid grid-2" style={{ gap: 12 }}>
      <div>
        <div className="small secondary">{t('energy.savingsKrw')}</div>
        <div className="big-number num" style={{ color: 'var(--status-good-text)' }}>
          {formatKrw(data.savings.krwPerDay)}
        </div>
        <div className="small muted">{t('energy.perYear', { value: formatKrw(data.savings.krwPerDay * 365) })}</div>
      </div>
      <div>
        <div className="small secondary">{t('energy.savingsCo2')}</div>
        <div className="big-number num">
          {formatNumber(data.savings.co2Tpd, 1)}
          <span className="kpi-unit">tCO₂/d</span>
        </div>
        <div className="small muted">
          {t('energy.fuelSaving', { pct: formatPercent(data.savings.fuelPct), tpd: formatNumber(data.savings.fuelTpd, 1) })}
        </div>
      </div>
    </div>
  )
}

interface SliderProps {
  id: string
  label: string
  value: number
  min: number
  max: number
  step: number
  unit: string
  onChange: (value: number) => void
}

function Slider({ id, label, value, min, max, step, unit, onChange }: SliderProps) {
  return (
    <div className="slider-row">
      <label htmlFor={id} className="small secondary">
        {label}
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} aria-valuetext={`${value} ${unit}`} />
      <output htmlFor={id} className="num mono small" style={{ textAlign: 'right' }}>
        {formatNumber(value, step < 1 ? (step < 0.1 ? 2 : 1) : 0)} {unit}
      </output>
    </div>
  )
}

export default function EnergyPage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const canWrite = useCan('write')
  const liveFeed = useTagValue('C-101.FEED_FLOW')
  const recommendation = useQuery({ queryKey: ['ai', 'energy', 'recommendation'], queryFn: api.ai.energyRecommendation, refetchInterval: 30_000 })
  const [whatIfDraft, setWhatIf] = useState<EnergyOptimizeRequest | null>(null)
  const baseline = recommendation.data?.current
  const roundedFeed = Math.round((liveFeed ?? 450) / 5) * 5
  const whatIf = useMemo<EnergyOptimizeRequest | null>(
    () => whatIfDraft ?? (baseline ? { o2: baseline.o2, fuelTph: baseline.fuelTph, flueTemp: baseline.flueTemp ?? 187, feedTph: roundedFeed } : null),
    [whatIfDraft, baseline, roundedFeed],
  )

  const debounced = useDebounced(whatIf, 350)
  const optimize = useQuery({
    queryKey: ['ai', 'energy', 'optimize', debounced],
    queryFn: () => api.ai.energyOptimize(debounced as EnergyOptimizeRequest),
    enabled: debounced !== null,
    placeholderData: keepPreviousData,
  })

  const moc = useMutation({
    mutationFn: (recommended: number) =>
      api.she.createMoc({
        title: t('energy.mocTitle', { value: formatNumber(recommended, 1) }),
        equipmentId: 'H-101',
        changeType: 'SETPOINT',
        before: `H-101.O2_SP=${formatNumber(recommendation.data?.current.o2, 1)}`,
        after: `H-101.O2_SP=${formatNumber(recommended, 1)}`,
        reason: t('energy.mocReason'),
      }),
  })

  const curveOption = useMemo(() => {
    const points: Array<[number, number]> = []
    for (let o2 = 1.0; o2 <= 6.001; o2 += 0.1) points.push([Number(o2.toFixed(1)), Number(heaterEfficiency(o2).toFixed(2))])
    const current = recommendation.data?.current
    const recommended = optimize.data?.recommended ?? recommendation.data?.recommended
    const o2Min = recommendation.data?.constraints.o2Min ?? 1.5
    const markers = [
      current && { name: t('energy.current'), value: [current.o2, current.efficiencyPct], itemStyle: { color: palette.series[1] }, label: { position: 'bottom' } },
      recommended && { name: t('energy.recommended'), value: [recommended.o2, recommended.efficiencyPct], itemStyle: { color: palette.series[2] } },
      whatIf && { name: t('energy.whatIf'), value: [whatIf.o2, heaterEfficiency(whatIf.o2)], itemStyle: { color: palette.series[6] } },
    ].filter(Boolean)
    return {
      grid: { left: 48, right: 20, top: 30, bottom: 40 },
      legend: { top: 0, textStyle: { color: palette.textSecondary }, data: [t('energy.curve'), t('energy.operatingPoints')] },
      tooltip: { ...baseTooltip(palette), trigger: 'item', formatter: (params: { name: string; value: [number, number] }) => `${params.name || 'O₂'}<br/>O₂ ${formatNumber(params.value[0], 1)}% → η ${formatNumber(params.value[1], 1)}%` },
      xAxis: { type: 'value', min: 1, max: 6, name: 'O₂ %', nameLocation: 'middle', nameGap: 26, ...baseAxis(palette) },
      yAxis: { type: 'value', min: 82, max: 93, name: 'η %', ...baseAxis(palette) },
      series: [
        {
          type: 'line',
          name: t('energy.curve'),
          data: points,
          showSymbol: false,
          lineStyle: { width: 2, color: palette.series[0] },
          itemStyle: { color: palette.series[0] },
          markArea: { silent: true, itemStyle: { color: 'rgba(220, 60, 61, 0.12)' }, label: { color: palette.textSecondary, formatter: t('energy.coLimitZone') }, data: [[{ xAxis: 1 }, { xAxis: o2Min }]] },
        },
        {
          type: 'scatter',
          name: t('energy.operatingPoints'),
          data: markers,
          symbolSize: 14,
          itemStyle: { color: palette.series[1], borderColor: palette.surface, borderWidth: 2 },
          label: { show: true, position: 'top', color: palette.text, formatter: (params: { name: string }) => params.name },
        },
      ],
    }
  }, [recommendation.data, optimize.data, whatIf, palette, t])

  return (
    <div className="stack">
      <PageHeader title={t('energy.title')} description={t('energy.description')} code="UI-08" />
      <div className="grid grid-2">
        <Panel
          title={t('energy.comparison')}
          subtitle={recommendation.data ? t('energy.model', { version: recommendation.data.modelVersion }) : undefined}
          actions={
            canWrite && recommendation.data ? (
              <button type="button" className="btn btn-sm btn-primary" disabled={moc.isPending || moc.isSuccess} onClick={() => moc.mutate(recommendation.data.recommended.o2)}>
                {moc.isSuccess ? t('energy.mocCreated') : t('energy.requestMoc')}
              </button>
            ) : undefined
          }
        >
          {moc.isError && <ApiErrorAlert error={moc.error} />}
          <QueryView query={recommendation}>
            {(data) => (
              <div className="stack">
                <ComparisonTable current={data.current} recommended={data.recommended} />
                <div className="small muted">{t('energy.constraints', { co: data.constraints.coMaxPpm, o2: data.constraints.o2Min })}</div>
              </div>
            )}
          </QueryView>
        </Panel>
        <Panel title={t('energy.savings')}>
          <QueryView query={recommendation}>{(data) => <SavingsSummary data={data} />}</QueryView>
        </Panel>
      </div>
      <div className="grid grid-2">
        <Panel title={t('energy.whatIfTitle')} subtitle={t('energy.whatIfHint')}>
          {!whatIf ? (
            recommendation.isError ? <ErrorState error={recommendation.error} onRetry={() => void recommendation.refetch()} /> : <Loading />
          ) : (
            <div className="stack" style={{ gap: 12 }}>
              <Slider id="whatif-o2" label={t('energy.o2')} value={whatIf.o2} min={1} max={6} step={0.1} unit="%" onChange={(o2) => setWhatIf({ ...whatIf, o2 })} />
              <Slider id="whatif-fuel" label={t('energy.fuel')} value={whatIf.fuelTph} min={8} max={11} step={0.05} unit="t/h" onChange={(fuelTph) => setWhatIf({ ...whatIf, fuelTph })} />
              <Slider id="whatif-flue" label={t('energy.flueTemp')} value={whatIf.flueTemp} min={160} max={220} step={1} unit="°C" onChange={(flueTemp) => setWhatIf({ ...whatIf, flueTemp })} />
              <Slider id="whatif-feed" label={t('energy.feed')} value={whatIf.feedTph} min={350} max={500} step={5} unit="t/h" onChange={(feedTph) => setWhatIf({ ...whatIf, feedTph })} />
              {optimize.isError && <ApiErrorAlert error={optimize.error} />}
              {optimize.data && (
                <div className="panel" style={{ padding: 12, background: 'var(--surface-2)' }} aria-live="polite">
                  <div className="row-between">
                    <span className="small secondary">{t('energy.whatIfResult')}</span>
                    {optimize.isFetching && <span className="small muted">{t('common.updating')}</span>}
                  </div>
                  <div className="row" style={{ gap: 18, marginTop: 6 }}>
                    <span>
                      {t('energy.recommendedO2')}: <strong className="num">{formatNumber(optimize.data.recommended.o2, 2)}%</strong>
                    </span>
                    <span>
                      {t('energy.efficiency')}: <strong className="num">{formatNumber(optimize.data.recommended.efficiencyPct, 1)}%</strong>
                    </span>
                    <span>
                      {t('energy.savingsKrw')}: <strong className="num">{formatKrw(optimize.data.savings.krwPerDay)}</strong>
                    </span>
                    <span>
                      CO₂: <strong className="num">{formatNumber(optimize.data.savings.co2Tpd, 1)} t/d</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>
        <Panel title={t('energy.curveTitle')} subtitle={t('energy.curveHint')}>
          <EChart option={curveOption} height={300} ariaLabel={t('energy.curveTitle')} />
        </Panel>
      </div>
    </div>
  )
}
