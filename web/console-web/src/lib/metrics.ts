import type { PredictedSoftSensorPoint, SoftSensorLatest, SoftSensorLatestResponse, SoftSensorPoint } from '../api/types'

export function computeMape(points: SoftSensorPoint[]): number | null {
  const pairs = points.filter((point): point is PredictedSoftSensorPoint & { labValue: number } => isPredicted(point) && typeof point.labValue === 'number' && point.labValue !== 0)
  if (pairs.length === 0) return null
  const total = pairs.reduce((sum, point) => sum + Math.abs((point.value - point.labValue) / point.labValue), 0)
  return (total / pairs.length) * 100
}

export function heaterEfficiency(o2: number): number {
  return o2 >= 2 ? 92 - 1.7 * (o2 - 2) : 92 - 6 * (2 - o2) ** 2
}

export function heaterCo(o2: number): number {
  return 30 + 2000 * Math.max(0, 1.8 - o2) ** 2
}

export function isPredicted(point: SoftSensorPoint): point is PredictedSoftSensorPoint {
  return typeof point.value === 'number' && typeof point.ciLo === 'number' && typeof point.ciHi === 'number'
}

export function toSoftSensorLatest(response: SoftSensorLatestResponse): SoftSensorLatest | null {
  const { prediction, lab } = response
  if (!prediction) return null
  return {
    ts: prediction.ts,
    value: prediction.value,
    ciLo: prediction.ciLo,
    ciHi: prediction.ciHi,
    labValue: lab?.t95 ?? null,
    labTs: lab?.sampleTs ?? null,
    errorPct: response.errorPct ?? lab?.errorPct ?? null,
    mapePct: response.mapePct ?? null,
    modelVersion: prediction.modelVersion,
  }
}
