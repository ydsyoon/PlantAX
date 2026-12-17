import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { SeriesBucket } from '../../api/types'
import { EChart } from '../../components/EChart'
import { Modal } from '../../components/Modal'
import { ErrorState, Loading } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatNumber, formatTime } from '../../lib/format'
import { findTagMeta } from '../../lib/tagCatalog'
import { useTagHistory } from '../../live/liveContext'

type RangeKey = '15m' | '1h' | '6h'

const RANGES: Record<RangeKey, { ms: number; bucket: SeriesBucket }> = {
  '15m': { ms: 15 * 60_000, bucket: 'raw' },
  '1h': { ms: 60 * 60_000, bucket: '10s' },
  '6h': { ms: 6 * 60 * 60_000, bucket: '1m' },
}

interface TagTrendModalProps {
  tag: string | null
  onClose: () => void
}

export function TagTrendModal({ tag, onClose }: TagTrendModalProps) {
  return (
    <Modal open={tag !== null} title={tag ?? ''} onClose={onClose}>
      {tag && <TagTrendBody tag={tag} />}
    </Modal>
  )
}

function TagTrendBody({ tag }: { tag: string }) {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const [range, setRange] = useState<RangeKey>('15m')
  const meta = findTagMeta(tag)
  const liveHistory = useTagHistory(tag)

  const series = useQuery({
    queryKey: ['historian', 'series', tag, range],
    queryFn: () => {
      const to = Date.now()
      return api.historian.series({ tags: [tag], from: to - RANGES[range].ms, to, bucket: RANGES[range].bucket })
    },
    refetchInterval: 15_000,
  })

  const points = useMemo(() => {
    const fromHistorian = series.data?.[tag]
    if (fromHistorian && fromHistorian.length > 0) return fromHistorian
    return series.isError ? liveHistory : []
  }, [series.data, series.isError, liveHistory, tag])

  const option = useMemo(() => {
    const hasBand = meta && meta.lo !== null && meta.hi !== null
    return {
      grid: { left: 56, right: 20, top: 24, bottom: 56 },
      tooltip: {
        ...baseTooltip(palette),
        trigger: 'axis',
        valueFormatter: (value: number) => `${formatNumber(value, 2)} ${meta?.unit ?? ''}`,
      },
      xAxis: { type: 'time', ...baseAxis(palette), splitLine: { show: false }, axisLabel: { ...baseAxis(palette).axisLabel, formatter: (value: number) => formatTime(value) } },
      yAxis: { type: 'value', scale: true, name: meta?.unit, ...baseAxis(palette) },
      dataZoom: [{ type: 'inside' }, { type: 'slider', height: 18, bottom: 8, borderColor: palette.grid, textStyle: { color: palette.textSecondary } }],
      series: [
        {
          type: 'line',
          name: tag,
          showSymbol: false,
          data: points,
          lineStyle: { width: 2, color: palette.series[0] },
          itemStyle: { color: palette.series[0] },
          markArea: hasBand
            ? { silent: true, itemStyle: { color: palette.band }, data: [[{ yAxis: meta.lo }, { yAxis: meta.hi }]] }
            : undefined,
        },
      ],
    }
  }, [points, palette, meta, tag])

  return (
    <div className="stack">
      <div className="row-between">
        <div className="secondary">
          {meta?.description}
          {meta && meta.lo !== null && meta.hi !== null && <span className="muted"> · {t('pid.normalBand', { lo: meta.lo, hi: meta.hi, unit: meta.unit })}</span>}
        </div>
        <div className="segmented" role="group" aria-label={t('pid.range')}>
          {(Object.keys(RANGES) as RangeKey[]).map((key) => (
            <button key={key} type="button" aria-pressed={range === key} onClick={() => setRange(key)}>
              {t(`pid.ranges.${key}`)}
            </button>
          ))}
        </div>
      </div>
      {series.isError && (
        <div className="alert warning" role="status">
          {t('pid.historianFallback')}
        </div>
      )}
      {series.isPending ? (
        <Loading />
      ) : points.length === 0 ? (
        series.isError ? <ErrorState error={series.error} onRetry={() => void series.refetch()} /> : <div className="state-box">{t('common.noData')}</div>
      ) : (
        <>
          <EChart option={option} height={320} ariaLabel={t('pid.trendAria', { tag })} />
          <details>
            <summary className="small secondary">{t('common.tableView')}</summary>
            <div className="table-scroll" style={{ maxHeight: 200 }}>
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">{t('common.time')}</th>
                    <th scope="col" className="num">{t('common.value')}</th>
                  </tr>
                </thead>
                <tbody>
                  {points.slice(-30).reverse().map(([ts, value]) => (
                    <tr key={ts}>
                      <td>{formatTime(ts)}</td>
                      <td className="num">{formatNumber(value, 3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
