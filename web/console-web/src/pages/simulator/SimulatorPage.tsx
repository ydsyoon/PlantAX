import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useApi } from '../../api/apiContext'
import type { GasLeakRequest, GasType, SimState } from '../../api/types'
import { useCan } from '../../auth/authContext'
import { Badge } from '../../components/Badges'
import { PageHeader, Panel } from '../../components/Panel'
import { ApiErrorAlert, QueryView } from '../../components/StatusViews'
import { formatNumber, formatPercent, formatSimClock } from '../../lib/format'

const TIME_SCALE_PRESETS = [1, 60, 600, 3600]

function ScenarioRow({ title, description, status, children }: { title: string; description: string; status?: ReactNode; children: ReactNode }) {
  return (
    <div className="row-between" style={{ padding: '12px 0', borderBottom: '1px solid var(--border)', alignItems: 'flex-start' }}>
      <div style={{ minWidth: 220, flex: 1 }}>
        <div className="row" style={{ fontWeight: 600 }}>
          {title} {status}
        </div>
        <div className="small secondary">{description}</div>
      </div>
      <div className="row">{children}</div>
    </div>
  )
}

export default function SimulatorPage() {
  const { t } = useTranslation()
  const api = useApi()
  const queryClient = useQueryClient()
  const canControl = useCan('sim.control')
  const state = useQuery({ queryKey: ['sim', 'state'], queryFn: api.sim.state, refetchInterval: 3_000 })
  const [timeScaleDraft, setTimeScale] = useState<number | null>(null)
  const [o2SetpointDraft, setO2Setpoint] = useState<number | null>(null)
  const [durationHours, setDurationHours] = useState(48)
  const [leak, setLeak] = useState<GasLeakRequest>({ detectorId: 'GD-101', gas: 'H2S', peak: 25, durationSimMin: 60 })

  const command = useMutation({
    mutationFn: (run: () => Promise<SimState>) => run(),
    onSuccess: (next) => {
      if (next) queryClient.setQueryData(['sim', 'state'], next)
      void queryClient.invalidateQueries({ queryKey: ['sim', 'state'] })
    },
  })

  const timeScale = timeScaleDraft ?? state.data?.timeScale ?? 60
  const o2Setpoint = o2SetpointDraft ?? state.data?.setpoints?.['H-101.O2_SP'] ?? 4
  const disabled = !canControl || command.isPending
  const scenarios = state.data?.scenarios

  return (
    <div className="stack">
      <PageHeader title={t('simulator.title')} description={t('simulator.description')} />
      {!canControl && (
        <div className="alert warning" role="status" data-testid="sim-role-hint">
          {t('simulator.roleHint')}
        </div>
      )}
      {command.isError && <ApiErrorAlert error={command.error} />}
      <div className="grid grid-main-side">
        <Panel title={t('simulator.scenarios')}>
          <ScenarioRow
            title={t('simulator.pumpDegradation')}
            description={t('simulator.pumpDegradationHint')}
            status={scenarios?.pumpDegradation?.active ? <Badge tone="warning" label={formatPercent((scenarios.pumpDegradation.progress ?? 0) * 100, 0)} /> : undefined}
          >
            <label className="row small">
              <span className="secondary">{t('simulator.durationH')}</span>
              <input className="input" type="number" min={1} max={500} style={{ width: 80 }} value={durationHours} onChange={(event) => setDurationHours(Number(event.target.value))} />
            </label>
            <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => command.mutate(() => api.sim.pumpDegradation(durationHours))}>
              {t('simulator.start')}
            </button>
            <button type="button" className="btn" disabled={disabled} onClick={() => command.mutate(api.sim.pumpRepair)}>
              {t('simulator.pumpRepair')}
            </button>
          </ScenarioRow>
          <ScenarioRow
            title={t('simulator.bypass')}
            description={t('simulator.bypassHint')}
            status={scenarios?.bypass?.active ? <Badge tone="warning" label={t('simulator.active')} /> : undefined}
          >
            <button type="button" className="btn" aria-pressed={Boolean(scenarios?.bypass?.active)} disabled={disabled} onClick={() => command.mutate(() => api.sim.bypass(!scenarios?.bypass?.active))}>
              {scenarios?.bypass?.active ? t('simulator.deactivate') : t('simulator.activate')}
            </button>
          </ScenarioRow>
          <ScenarioRow
            title={t('simulator.gasLeak')}
            description={t('simulator.gasLeakHint')}
            status={scenarios?.gasLeaks?.length ? <Badge tone="critical" label={t('simulator.leaksActive', { count: scenarios.gasLeaks.length })} /> : undefined}
          >
            <select className="input" aria-label={t('gasPpe.detector')} style={{ width: 'auto' }} value={leak.detectorId} onChange={(event) => setLeak({ ...leak, detectorId: event.target.value })}>
              <option value="GD-101">GD-101</option>
              <option value="GD-102">GD-102</option>
            </select>
            <select className="input" aria-label={t('simulator.gas')} style={{ width: 'auto' }} value={leak.gas} onChange={(event) => setLeak({ ...leak, gas: event.target.value as GasType })}>
              <option value="H2S">H2S</option>
              <option value="LEL">LEL</option>
              <option value="O2">O2</option>
            </select>
            <label className="row small">
              <span className="secondary">{t('simulator.peak')}</span>
              <input className="input" type="number" min={0} style={{ width: 70 }} value={leak.peak} onChange={(event) => setLeak({ ...leak, peak: Number(event.target.value) })} />
            </label>
            <label className="row small">
              <span className="secondary">{t('simulator.durationMin')}</span>
              <input className="input" type="number" min={5} style={{ width: 70 }} value={leak.durationSimMin} onChange={(event) => setLeak({ ...leak, durationSimMin: Number(event.target.value) })} />
            </label>
            <button type="button" className="btn btn-danger" disabled={disabled} onClick={() => command.mutate(() => api.sim.gasLeak(leak))}>
              {t('simulator.inject')}
            </button>
          </ScenarioRow>
          <ScenarioRow
            title={t('simulator.meterFault')}
            description={t('simulator.meterFaultHint')}
            status={scenarios?.meterFault?.active ? <Badge tone="warning" label={t('simulator.active')} /> : undefined}
          >
            <button type="button" className="btn" aria-pressed={Boolean(scenarios?.meterFault?.active)} disabled={disabled} onClick={() => command.mutate(() => api.sim.meterFault(!scenarios?.meterFault?.active))}>
              {scenarios?.meterFault?.active ? t('simulator.deactivate') : t('simulator.activate')}
            </button>
          </ScenarioRow>
          <ScenarioRow title={t('simulator.reset')} description={t('simulator.resetHint')}>
            <button type="button" className="btn btn-danger" disabled={disabled} onClick={() => command.mutate(api.sim.reset)}>
              {t('simulator.reset')}
            </button>
          </ScenarioRow>
        </Panel>
        <div className="stack">
          <Panel title={t('simulator.state')}>
            <QueryView query={state}>
              {(data) => (
                <dl className="details-list">
                  <dt>{t('app.simClock')}</dt>
                  <dd className="mono">{formatSimClock(data.simClockH)}</dd>
                  <dt>{t('simulator.timeScale')}</dt>
                  <dd className="mono">×{data.timeScale}</dd>
                  {Object.entries(data.setpoints ?? {}).map(([key, value]) => (
                    <div key={key} style={{ display: 'contents' }}>
                      <dt className="mono">{key}</dt>
                      <dd className="mono">{formatNumber(value, 2)}</dd>
                    </div>
                  ))}
                  <dt>{t('simulator.pumpDegradation')}</dt>
                  <dd>
                    <div className="bar-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((data.scenarios?.pumpDegradation?.progress ?? 0) * 100)} aria-label={t('simulator.pumpDegradation')}>
                      <div className="bar-fill" style={{ width: `${(data.scenarios?.pumpDegradation?.progress ?? 0) * 100}%`, background: 'var(--series-2)' }} />
                    </div>
                  </dd>
                </dl>
              )}
            </QueryView>
          </Panel>
          <Panel title={t('simulator.timeScale')}>
            <div className="stack" style={{ gap: 10 }}>
              <div className="segmented" role="group" aria-label={t('simulator.timeScalePresets')}>
                {TIME_SCALE_PRESETS.map((preset) => (
                  <button key={preset} type="button" aria-pressed={timeScale === preset} onClick={() => setTimeScale(preset)}>
                    ×{preset}
                  </button>
                ))}
              </div>
              <div className="row">
                <label htmlFor="sim-scale" className="visually-hidden">
                  {t('simulator.timeScale')}
                </label>
                <input id="sim-scale" className="input" type="number" min={1} max={3600} value={timeScale} style={{ width: 110 }} onChange={(event) => setTimeScale(Number(event.target.value))} />
                <button type="button" className="btn btn-primary" disabled={disabled || timeScale < 1 || timeScale > 3600} onClick={() => command.mutate(() => api.sim.setTimeScale(timeScale))}>
                  {t('common.apply')}
                </button>
              </div>
              <div className="small muted">{t('simulator.timeScaleHint')}</div>
            </div>
          </Panel>
          <Panel title={t('simulator.o2Setpoint')}>
            <div className="stack" style={{ gap: 10 }}>
              <div className="slider-row" style={{ gridTemplateColumns: 'minmax(0,1fr) 70px' }}>
                <input type="range" min={1.5} max={6} step={0.1} value={o2Setpoint} aria-label={t('simulator.o2Setpoint')} onChange={(event) => setO2Setpoint(Number(event.target.value))} />
                <output className="mono num">{formatNumber(o2Setpoint, 1)}%</output>
              </div>
              <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => command.mutate(() => api.sim.setSetpoints({ 'H-101.O2_SP': o2Setpoint }))}>
                {t('simulator.applySetpoint')}
              </button>
              <div className="small muted">{t('simulator.o2Hint')}</div>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}
