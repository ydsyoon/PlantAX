import type { GasLeakRequest, SimState, TagSnapshot } from '../api/types'
import { heaterCo, heaterEfficiency } from '../lib/metrics'

export function createRandom(seed: number) {
  let state = seed >>> 0
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
  const gaussian = (sigma: number) => {
    const u = Math.max(uniform(), 1e-9)
    const v = uniform()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sigma
  }
  return { uniform, gaussian }
}

export type Random = ReturnType<typeof createRandom>

interface ActiveLeak extends GasLeakRequest {
  startClockH: number
}

export interface PlantScenarioState {
  pumpActive: boolean
  pumpStartClockH: number
  pumpDurationH: number
  bypassActive: boolean
  bypassStartClockH: number
  meterFault: boolean
  leaks: ActiveLeak[]
  o2: number
  o2Setpoint: number
  feedSetpoint: number
}

export function degradationAt(scenario: PlantScenarioState, clockH: number): number {
  if (!scenario.pumpActive) return 0
  return Math.min(1, Math.max(0, (clockH - scenario.pumpStartClockH) / scenario.pumpDurationH))
}

export function degradationShape(d: number): number {
  return 0.3 * d + 0.7 * d ** 3
}

function leakContribution(leaks: ActiveLeak[], detectorId: string, gas: string, clockH: number): number {
  let total = 0
  for (const leak of leaks) {
    if (leak.detectorId !== detectorId || leak.gas !== gas) continue
    const elapsedMin = (clockH - leak.startClockH) * 60
    if (elapsedMin < 0 || elapsedMin > leak.durationSimMin) continue
    const rampMin = 5
    const fraction = elapsedMin < rampMin ? elapsedMin / rampMin : elapsedMin > leak.durationSimMin - rampMin ? (leak.durationSimMin - elapsedMin) / rampMin : 1
    total += leak.peak * Math.max(0, fraction)
  }
  return total
}

export function computeTagValues(scenario: PlantScenarioState, clockH: number, random: Random): Record<string, number> {
  const noise = (span: number) => random.gaussian(span * 0.02)
  const bypassFraction = scenario.bypassActive ? Math.min(1, Math.max(0, (clockH - scenario.bypassStartClockH) * 2)) : 0
  const d = degradationAt(scenario, clockH)
  const f = degradationShape(d)
  const tripped = d >= 1
  const feed = tripped ? 0 : scenario.feedSetpoint - 70 * bypassFraction + noise(20)
  const naphthaShare = 0.15 - 0.01 * bypassFraction
  const dieselShare = 0.25 + 0.008 * bypassFraction
  const lossFactor = 1 - 0.003
  const residShare = 1 - 0.025 - naphthaShare - 0.12 - dieselShare
  const refluxRatio = 1.5 - 0.15 * bypassFraction + noise(0.4)
  const naphtha = feed * naphthaShare * lossFactor
  const o2 = scenario.o2 + noise(3.5) * 0.5
  const efficiency = heaterEfficiency(o2)
  const heatDuty = Math.max(feed, 1) * 0.19
  const values: Record<string, number> = {
    'C-101.FEED_FLOW': feed,
    'C-101.TOP_TEMP': 121 + 3 * bypassFraction + noise(6),
    'C-101.TOP_PRESS': 1.2 + noise(0.2),
    'C-101.REFLUX_FLOW': refluxRatio * naphtha,
    'C-101.REFLUX_RATIO': refluxRatio,
    'C-101.TRAY10_TEMP': 180 + noise(10),
    'C-101.TRAY20_TEMP': 250 + noise(10),
    'C-101.BOTTOM_TEMP': 345 + noise(10),
    'C-101.NAPHTHA_DRAW_TEMP': 150 + 4 * bypassFraction + noise(10),
    'C-101.LPG_FLOW': feed * 0.025 * lossFactor,
    'C-101.NAPHTHA_FLOW': naphtha,
    'C-101.KERO_FLOW': feed * 0.12 * lossFactor,
    'C-101.DIESEL_FLOW': feed * dieselShare * lossFactor,
    'C-101.RESID_FLOW': feed * residShare * lossFactor * (scenario.meterFault ? 1.03 : 1),
    'H-101.OUTLET_TEMP': 360 + noise(10),
    'H-101.FUEL_FLOW': heatDuty / (10 * (efficiency / 100)),
    'H-101.O2': o2,
    'H-101.FLUE_TEMP': 175 + 6 * (o2 - 2) + noise(30) * 0.3,
    'H-101.CO': heaterCo(o2) + Math.abs(noise(100)) * 0.2,
    'H-101.EFFICIENCY': efficiency,
    'P-101.FLOW': feed,
    'P-101.DISCH_PRESS': tripped ? 2 : 15 + noise(2),
    'P-101.VIB': tripped ? 7.1 : 2.0 * (1 + 2.55 * f) + random.gaussian(0.05),
    'P-101.BRG_TEMP': 65 + 25 * f + noise(5),
    'P-101.CURRENT': tripped ? 0 : 120 + 8 * f + noise(5),
  }
  for (const detector of ['GD-101', 'GD-102']) {
    values[`${detector}.H2S`] = Math.max(0, 0.3 + Math.abs(noise(1)) + leakContribution(scenario.leaks, detector, 'H2S', clockH))
    values[`${detector}.LEL`] = Math.max(0, 0.4 + Math.abs(noise(1)) + leakContribution(scenario.leaks, detector, 'LEL', clockH))
    values[`${detector}.O2`] = 20.85 + noise(0.3) - leakContribution(scenario.leaks, detector, 'O2', clockH)
  }
  return values
}

export function t95From(values: Record<string, number>): number {
  return (
    168 +
    0.9 * (values['C-101.TOP_TEMP'] - 121) +
    0.6 * (values['C-101.NAPHTHA_DRAW_TEMP'] - 150) -
    4.0 * (values['C-101.REFLUX_RATIO'] - 1.5) +
    0.02 * (values['C-101.FEED_FLOW'] - 450)
  )
}

export class MockPlant {
  timeScale = 60
  simClockH: number
  scenario: PlantScenarioState
  private lastAdvanceMs: number
  private readonly random: Random

  constructor(nowMs: number = Date.now(), seed = 42) {
    this.random = createRandom(seed)
    this.simClockH = 36
    this.lastAdvanceMs = nowMs
    this.scenario = {
      pumpActive: true,
      pumpStartClockH: 36 - 0.42 * 48,
      pumpDurationH: 48,
      bypassActive: false,
      bypassStartClockH: 0,
      meterFault: false,
      leaks: [],
      o2: 4,
      o2Setpoint: 4,
      feedSetpoint: 450,
    }
  }

  advance(nowMs: number = Date.now()): void {
    const elapsedS = Math.max(0, (nowMs - this.lastAdvanceMs) / 1000)
    this.lastAdvanceMs = nowMs
    const simHours = (elapsedS * this.timeScale) / 3600
    this.simClockH += simHours
    const tauH = 10 / 60
    const alpha = 1 - Math.exp(-simHours / tauH)
    this.scenario.o2 += (this.scenario.o2Setpoint - this.scenario.o2) * alpha
    this.scenario.leaks = this.scenario.leaks.filter((leak) => (this.simClockH - leak.startClockH) * 60 <= leak.durationSimMin)
  }

  clockAt(tsMs: number, nowMs: number = Date.now()): number {
    return this.simClockH - ((nowMs - tsMs) / 1000) * (this.timeScale / 3600)
  }

  values(clockH: number = this.simClockH): Record<string, number> {
    return computeTagValues(this.scenario, clockH, this.random)
  }

  snapshot(nowMs: number = Date.now()): TagSnapshot {
    this.advance(nowMs)
    return { ts: nowMs, simTimeMs: Math.round(this.simClockH * 3_600_000), simClockH: Number(this.simClockH.toFixed(4)), values: roundValues(this.values()) }
  }

  degradation(): number {
    return degradationAt(this.scenario, this.simClockH)
  }

  state(): SimState {
    return {
      timeScale: this.timeScale,
      simClockH: Number(this.simClockH.toFixed(3)),
      scenarios: {
        pumpDegradation: { active: this.scenario.pumpActive, progress: Number(this.degradation().toFixed(3)), durationSimHours: this.scenario.pumpDurationH },
        bypass: { active: this.scenario.bypassActive },
        gasLeaks: this.scenario.leaks.map((leak) => ({
          detectorId: leak.detectorId,
          gas: leak.gas,
          peak: leak.peak,
          durationSimMin: leak.durationSimMin,
          elapsedSimMin: Number(((this.simClockH - leak.startClockH) * 60).toFixed(1)),
        })),
        meterFault: { active: this.scenario.meterFault },
      },
      setpoints: { 'H-101.O2_SP': this.scenario.o2Setpoint, 'C-101.FEED_SP': this.scenario.feedSetpoint },
    }
  }

  startPumpDegradation(durationSimHours: number): void {
    this.scenario.pumpActive = true
    this.scenario.pumpStartClockH = this.simClockH
    this.scenario.pumpDurationH = Math.max(1, durationSimHours)
  }

  repairPump(): void {
    this.scenario.pumpActive = false
  }

  setBypass(active: boolean): void {
    this.scenario.bypassActive = active
    this.scenario.bypassStartClockH = this.simClockH
  }

  addLeak(leak: GasLeakRequest): void {
    this.scenario.leaks.push({ ...leak, startClockH: this.simClockH })
  }

  setMeterFault(active: boolean): void {
    this.scenario.meterFault = active
  }

  setSetpoints(setpoints: Record<string, number>): void {
    if (typeof setpoints['H-101.O2_SP'] === 'number') this.scenario.o2Setpoint = Math.min(8, Math.max(0.5, setpoints['H-101.O2_SP']))
    if (typeof setpoints['C-101.FEED_SP'] === 'number') this.scenario.feedSetpoint = setpoints['C-101.FEED_SP']
  }

  reset(): void {
    this.scenario = { ...this.scenario, pumpActive: false, bypassActive: false, meterFault: false, leaks: [], o2Setpoint: 4, feedSetpoint: 450 }
    this.timeScale = 60
  }
}

export function roundValues(values: Record<string, number>): Record<string, number> {
  const rounded: Record<string, number> = {}
  for (const [key, value] of Object.entries(values)) rounded[key] = Math.round(value * 1000) / 1000
  return rounded
}
