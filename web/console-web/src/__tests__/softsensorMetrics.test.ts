import { describe, expect, it } from 'vitest'
import type { SoftSensorPoint } from '../api/types'
import { computeMape, isPredicted, toSoftSensorLatest } from '../lib/metrics'

describe('soft-sensor series handling', () => {
  const series: SoftSensorPoint[] = [
    { ts: 1, value: null, ciLo: null, ciHi: null, labValue: 167.9 },
    { ts: 2, value: 168.0, ciLo: 167.0, ciHi: 169.0, labValue: null },
    { ts: 3, value: 170.0, ciLo: 169.0, ciHi: 171.0, labValue: 168.0 },
  ]

  it('ignores lab-only rows when plotting and computing MAPE', () => {
    expect(series.filter(isPredicted).map((point) => point.ts)).toEqual([2, 3])
    expect(computeMape(series)).toBeCloseTo((2 / 168) * 100, 6)
  })

  it('returns null MAPE when no row has both a prediction and a lab value', () => {
    expect(computeMape(series.slice(0, 2))).toBeNull()
  })
})

describe('toSoftSensorLatest', () => {
  it('flattens the production-svc response', () => {
    expect(
      toSoftSensorLatest({
        prediction: { ts: 10, value: 168.34, ciLo: 166.98, ciHi: 168.97, modelVersion: 'softsensor-t95@1' },
        lab: { sampleId: 'LAB-000083', sampleTs: 5, t95: 168.15, predictedT95: 168.43, errorPct: 0.167 },
        errorPct: 0.167,
        mapePct: 0.128,
      }),
    ).toEqual({ ts: 10, value: 168.34, ciLo: 166.98, ciHi: 168.97, labValue: 168.15, labTs: 5, errorPct: 0.167, mapePct: 0.128, modelVersion: 'softsensor-t95@1' })
  })

  it('handles a response without prediction or lab sample', () => {
    expect(toSoftSensorLatest({ prediction: null, lab: null, errorPct: null, mapePct: null })).toBeNull()
  })
})
