import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { PpeViolation } from '../../api/types'
import { useCan } from '../../auth/authContext'
import { Badge, GasLevelBadge } from '../../components/Badges'
import { AuthorizedImage } from '../../components/AuthorizedImage'
import { EChart } from '../../components/EChart'
import { PageHeader, Panel } from '../../components/Panel'
import { ApiErrorAlert, QueryView } from '../../components/StatusViews'
import { baseAxis, baseTooltip, useChartPalette } from '../../lib/chartTheme'
import { formatDateTime, formatNumber, formatPercent, formatTime } from '../../lib/format'
import { DetectorMap } from './DetectorMap'

const SNAPSHOT_SIZE = { width: 640, height: 480 }

function bboxStyle(bbox: PpeViolation['bbox']) {
  const [x, y, w, h] = bbox
  const normalized = Math.max(x, y, w, h) <= 1
  const scaleX = normalized ? 100 : 100 / SNAPSHOT_SIZE.width
  const scaleY = normalized ? 100 : 100 / SNAPSHOT_SIZE.height
  return { left: `${x * scaleX}%`, top: `${y * scaleY}%`, width: `${w * scaleX}%`, height: `${h * scaleY}%` }
}

export default function GasPpePage() {
  const { t } = useTranslation()
  const api = useApi()
  const palette = useChartPalette()
  const queryClient = useQueryClient()
  const canWrite = useCan('write')

  const detectors = useQuery({ queryKey: ['she', 'detectors'], queryFn: api.she.gasDetectors, refetchInterval: 5_000 })
  const alarms = useQuery({ queryKey: ['she', 'gas-alarms', true], queryFn: () => api.she.gasAlarms(true), refetchInterval: 5_000 })
  const violations = useQuery({ queryKey: ['she', 'ppe', 24], queryFn: () => api.she.ppeViolations(24), refetchInterval: 15_000 })
  const heatmap = useQuery({ queryKey: ['she', 'ppe-heatmap'], queryFn: api.she.ppeHeatmap, refetchInterval: 30_000 })

  const ack = useMutation({
    mutationFn: (alarmId: string) => api.she.ackGasAlarm(alarmId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['she', 'gas-alarms'] }),
  })
  const simulate = useMutation({
    mutationFn: () => api.ai.visionSimulate('CAM-01', 'P-101 정비구역', 'NO_HELMET'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['she', 'ppe'] })
      void queryClient.invalidateQueries({ queryKey: ['she', 'ppe-heatmap'] })
    },
  })

  const heatmapOption = useMemo(() => {
    const rows = [...(heatmap.data ?? [])].sort((left, right) => right.count - left.count)
    const max = Math.max(1, ...rows.map((row) => row.count))
    return {
      grid: { left: 130, right: 40, top: 8, bottom: 24 },
      tooltip: { ...baseTooltip(palette), trigger: 'axis', axisPointer: { type: 'shadow' } },
      xAxis: { type: 'value', minInterval: 1, ...baseAxis(palette) },
      yAxis: { type: 'category', inverse: true, data: rows.map((row) => row.zone), ...baseAxis(palette) },
      visualMap: { show: false, min: 0, max, dimension: 0, inRange: { color: [palette.sequential[2], palette.sequential[5]] } },
      series: [
        {
          type: 'bar',
          name: t('gasPpe.violations'),
          data: rows.map((row) => row.count),
          barMaxWidth: 18,
          itemStyle: { borderRadius: [0, 4, 4, 0] },
          label: { show: true, position: 'right', color: palette.text },
        },
      ],
    }
  }, [heatmap.data, palette, t])

  return (
    <div className="stack">
      <PageHeader
        title={t('gasPpe.title')}
        description={t('gasPpe.description')}
        code="UI-06"
        actions={
          canWrite ? (
            <button type="button" className="btn" onClick={() => simulate.mutate()} disabled={simulate.isPending}>
              {t('gasPpe.simulatePpe')}
            </button>
          ) : undefined
        }
      />
      {simulate.isError && <ApiErrorAlert error={simulate.error} />}
      <div className="grid grid-main-side">
        <Panel title={t('gasPpe.map')} subtitle={t('gasPpe.mapHint')}>
          <QueryView query={detectors}>{(items) => <DetectorMap detectors={items} />}</QueryView>
          <div className="legend" style={{ marginTop: 8 }}>
            <span>
              <span className="legend-swatch" style={{ background: 'var(--status-good)' }} />
              {t('gasLevel.NORMAL')}
            </span>
            <span>
              <span className="legend-swatch" style={{ background: 'var(--status-warning)' }} />
              {t('gasLevel.FIRST')} (H2S ≥ 10ppm, LEL ≥ 10%)
            </span>
            <span>
              <span className="legend-swatch" style={{ background: 'var(--status-critical)' }} />
              {t('gasLevel.SECOND')} (H2S ≥ 15ppm, LEL ≥ 25%)
            </span>
          </div>
        </Panel>
        <Panel title={t('gasPpe.activeAlarms')} flush>
          {ack.isError && (
            <div style={{ padding: 12 }}>
              <ApiErrorAlert error={ack.error} />
            </div>
          )}
          <QueryView query={alarms} emptyMessage={t('gasPpe.noAlarms')}>
            {(items) => (
              <table className="data">
                <caption className="visually-hidden">{t('gasPpe.activeAlarms')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('common.time')}</th>
                    <th scope="col">{t('gasPpe.detector')}</th>
                    <th scope="col" className="num">{t('common.value')}</th>
                    <th scope="col">{t('gasPpe.level')}</th>
                    <th scope="col">
                      <span className="visually-hidden">{t('common.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((alarm) => (
                    <tr key={alarm.alarmId}>
                      <td>{formatTime(alarm.ts)}</td>
                      <td>
                        <span className="mono">{alarm.detectorId}</span> {alarm.gas}
                        <div className="small muted">{t(`gasAlarmState.${alarm.state}`, { defaultValue: alarm.state })}</div>
                      </td>
                      <td className="num">
                        {formatNumber(alarm.value, 1)} {alarm.unit}
                        <div className="small muted">≥ {alarm.threshold}</div>
                      </td>
                      <td>
                        <GasLevelBadge level={alarm.level} />
                      </td>
                      <td>
                        {alarm.acknowledged ? (
                          <Badge tone="neutral" label={t('gasPpe.acked')} />
                        ) : (
                          <button type="button" className="btn btn-sm btn-primary" disabled={!canWrite || ack.isPending} onClick={() => ack.mutate(alarm.alarmId)}>
                            {t('gasPpe.ack')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </QueryView>
        </Panel>
      </div>
      <div className="grid grid-main-side">
        <Panel title={t('gasPpe.ppeEvents')} subtitle={t('gasPpe.ppeHint')}>
          <QueryView query={violations} emptyMessage={t('gasPpe.noPpe')}>
            {(items) => (
              <div className="ppe-grid">
                {items.slice(0, 12).map((violation) => (
                  <figure key={violation.eventId} className="panel" style={{ margin: 0, padding: 8 }}>
                    <div className="snapshot">
                      <AuthorizedImage src={api.ai.snapshotUrl(violation.snapshotUrl)} alt={t('gasPpe.snapshotAlt', { camera: violation.cameraId, zone: violation.zone })} />
                      <span className="bbox" style={bboxStyle(violation.bbox)} aria-hidden="true" />
                    </div>
                    <figcaption className="stack" style={{ gap: 4, marginTop: 8 }}>
                      <span className="row-between">
                        <Badge tone="serious" label={t(`ppeViolation.${violation.violation}`, { defaultValue: violation.violation })} />
                        <span className="small muted">{formatPercent(violation.confidence * 100, 0)}</span>
                      </span>
                      <span className="small">
                        <span className="mono">{violation.cameraId}</span> · {violation.zone}
                      </span>
                      <span className="small muted">
                        {formatDateTime(violation.ts)} · {violation.modelVersion}
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </QueryView>
        </Panel>
        <Panel title={t('gasPpe.zoneHeatmap')} subtitle={t('gasPpe.zoneHint')}>
          <QueryView query={heatmap}>
            {(rows) => <EChart option={heatmapOption} height={Math.max(180, rows.length * 36 + 40)} ariaLabel={t('gasPpe.zoneHeatmap')} />}
          </QueryView>
        </Panel>
      </div>
    </div>
  )
}
