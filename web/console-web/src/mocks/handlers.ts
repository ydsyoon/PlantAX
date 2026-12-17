import { delay, http, HttpResponse } from 'msw'
import type {
  AnomalyEvent,
  AnomalyScore,
  CreatePermitRequest,
  CreateWorkOrderRequest,
  EnergyOptimizeRequest,
  EnergyRecommendation,
  GasLeakRequest,
  GasTestRequest,
  LabResult,
  LotoRequest,
  Permit,
  PpeViolation,
  SoftSensorPoint,
  TagSeries,
  WorkOrderTransitionRequest,
} from '../api/types'
import { evaluateGasTest } from '../lib/workflow'
import { heaterCo, heaterEfficiency } from '../lib/metrics'
import { TAG_CATALOG } from '../lib/tagCatalog'
import { getMockDb, pumpScoreFromVibration, riskTemplate } from './mockDb'
import { computeTagValues, createRandom, degradationAt, t95From } from './mockPlant'
import { composeAnswer, RAG_DOCUMENTS, retrieve } from './ragCorpus'

const HOUR = 3_600_000
const API = '*/api'
const FUEL_PRICE_KRW_PER_T = 650_000
const CO2_PER_T_FUEL = 3.15

function error(status: number, code: string, message: string, details?: Record<string, unknown>) {
  return HttpResponse.json({ code, message, details: details ?? {} }, { status })
}

function userFrom(request: Request): string {
  return request.headers.get('X-User-Id') ?? 'dev'
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function energyAt(o2: number, feedTph: number, flueTemp?: number) {
  const efficiency = heaterEfficiency(o2) - (flueTemp !== undefined ? 0.04 * (flueTemp - (175 + 6 * (o2 - 2))) : 0)
  const fuelTph = (feedTph * 0.19) / (10 * (efficiency / 100))
  return { o2: round(o2, 2), fuelTph: round(fuelTph, 3), efficiencyPct: round(efficiency, 2), flueTemp: round(175 + 6 * (o2 - 2), 1), coPpm: round(heaterCo(o2), 0) }
}

function recommendationFor(currentO2: number, feedTph: number, currentFuel?: number, flueTemp?: number): EnergyRecommendation {
  const current = energyAt(currentO2, feedTph, flueTemp)
  if (currentFuel !== undefined) current.fuelTph = round(currentFuel, 3)
  const recommended = energyAt(2.0, feedTph)
  const fuelSavingTph = Math.max(0, current.fuelTph - recommended.fuelTph)
  return {
    ts: Date.now(),
    current,
    recommended,
    savings: {
      fuelPct: round((fuelSavingTph / current.fuelTph) * 100, 2),
      fuelTpd: round(fuelSavingTph * 24, 2),
      krwPerDay: Math.round(fuelSavingTph * 24 * FUEL_PRICE_KRW_PER_T),
      co2Tpd: round(fuelSavingTph * 24 * CO2_PER_T_FUEL, 1),
    },
    constraints: { coMaxPpm: 100, o2Min: 1.5 },
    modelVersion: 'heater-eff@1',
  }
}

function seriesFor(tags: string[], from: number, to: number, bucket: string): TagSeries {
  const db = getMockDb()
  const stepMs = bucket === '1h' ? HOUR : bucket === '1m' ? 60_000 : bucket === '10s' ? 10_000 : 1_000
  const maxPoints = 2000
  const step = Math.max(stepMs, Math.ceil((to - from) / maxPoints))
  const random = createRandom(Math.floor(from / step))
  const now = Date.now()
  const result: TagSeries = {}
  for (const tag of tags) result[tag] = []
  for (let ts = Math.ceil(from / step) * step; ts <= to; ts += step) {
    const clockH = db.plant.clockAt(ts, now)
    const values = computeTagValues(db.plant.scenario, clockH, random)
    for (const tag of tags) {
      const value = values[tag]
      if (typeof value === 'number') result[tag].push([ts, round(value, 3)])
    }
  }
  return result
}

function softSensorSeries(hours: number): SoftSensorPoint[] {
  const db = getMockDb()
  const now = Date.now()
  const step = 5 * 60_000
  const random = createRandom(Math.floor(now / HOUR))
  const points: SoftSensorPoint[] = []
  for (let ts = now - hours * HOUR; ts <= now; ts += step) {
    const values = computeTagValues(db.plant.scenario, db.plant.clockAt(ts, now), random)
    const truth = t95From(values)
    const value = truth + random.gaussian(0.6)
    const isLabSample = Math.round((ts - (now - hours * HOUR)) / step) % 6 === 0
    points.push({
      ts,
      value: round(value, 2),
      ciLo: round(value - 0.9 - random.uniform() * 0.2, 2),
      ciHi: round(value + 0.9 + random.uniform() * 0.2, 2),
      labValue: isLabSample ? round(truth + random.gaussian(0.4), 1) : null,
    })
  }
  return points
}

function labResults(limit: number): LabResult[] {
  const db = getMockDb()
  const now = Date.now()
  const random = createRandom(97)
  return Array.from({ length: limit }, (_, index) => {
    const sampleTs = now - index * 30 * 60_000
    const values = computeTagValues(db.plant.scenario, db.plant.clockAt(sampleTs, now), random)
    return { sampleId: `LAB-${String(120 - index).padStart(6, '0')}`, sampleTs, simClockH: round(db.plant.clockAt(sampleTs, now), 2), t95: round(t95From(values) + random.gaussian(0.4), 1) }
  })
}

function anomalyHistory(equipmentId: string, hours: number): AnomalyEvent[] {
  const db = getMockDb()
  const now = Date.now()
  const random = createRandom(equipmentId.length * 31)
  const events: AnomalyEvent[] = []
  const step = 10 * 60_000
  for (let ts = now - hours * HOUR; ts <= now; ts += step) {
    let score: number
    if (equipmentId === 'P-101') {
      const clockAtTs = db.plant.clockAt(ts, now)
      const syntheticClock = db.plant.simClockH - ((now - ts) / HOUR) * 1.5
      const d = degradationAt(db.plant.scenario, Math.max(clockAtTs, syntheticClock))
      const vibration = 2 * (1 + 2.55 * (0.3 * d + 0.7 * d ** 3))
      score = pumpScoreFromVibration(vibration) + random.gaussian(0.02)
    } else {
      score = 0.12 + random.uniform() * 0.12
    }
    score = Math.min(0.99, Math.max(0.01, score))
    events.push({
      eventId: `AN-${equipmentId}-${ts}`,
      ts,
      simClockH: round(db.plant.clockAt(ts, now), 2),
      equipmentId,
      score: round(score, 3),
      threshold: 0.6,
      severity: score >= 0.9 ? 'CRITICAL' : score >= 0.6 ? 'WARNING' : 'NORMAL',
      rulHours: null,
      contributions: [],
      modelVersion: 'pump-anomaly@3',
    })
  }
  return events
}

function scoreHistory(equipmentId: string, limit: number): AnomalyScore[] {
  return anomalyHistory(equipmentId, 24)
    .slice(-limit)
    .map((event) => ({ equipmentId, score: event.score, severity: event.severity, rulHours: event.rulHours, contributions: event.contributions, ts: event.ts, simClockH: event.simClockH, threshold: 0.6 }))
}

function snapshotSvg(violation: PpeViolation | undefined): string {
  const zone = violation?.zone ?? 'CAM'
  const helmet = violation?.violation !== 'NO_HELMET'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
<rect width="640" height="480" fill="#2b3440"/>
<rect y="330" width="640" height="150" fill="#39434f"/>
<rect x="40" y="120" width="160" height="210" fill="#4a5562"/>
<circle cx="120" cy="300" r="46" fill="#56616f"/>
<rect x="430" y="80" width="70" height="250" rx="30" fill="#4f5a67"/>
<circle cx="310" cy="135" r="34" fill="#d9b59a"/>
${helmet ? '<path d="M274 128 a36 32 0 0 1 72 0 z" fill="#f2c200"/>' : ''}
<rect x="280" y="170" width="60" height="110" rx="12" fill="${violation?.violation === 'NO_VEST' ? '#3b5b8a' : '#f47230'}"/>
<rect x="284" y="280" width="22" height="70" fill="#253246"/>
<rect x="314" y="280" width="22" height="70" fill="#253246"/>
<text x="16" y="28" font-family="monospace" font-size="18" fill="#ffffff">${violation?.cameraId ?? 'CAM'} · ${zone}</text>
<text x="16" y="460" font-family="monospace" font-size="16" fill="#cfd6df">${new Date(violation?.ts ?? Date.now()).toISOString()}</text>
</svg>`
}

function findPermit(permitNo: string): Permit | undefined {
  return getMockDb().permits.find((permit) => permit.permitNo === permitNo)
}

function withSimops(permit: Permit): Permit {
  const db = getMockDb()
  permit.simopsConflicts = ['CLOSED', 'REJECTED', 'CANCELLED'].includes(permit.status) ? [] : db.simopsFor(permit)
  return permit
}

function permitRoute(path: string, mutate: (permit: Permit, request: Request) => Promise<Response> | Response) {
  return http.post(`${API}/she/permits/:permitNo/${path}`, async ({ params, request }) => {
    const permit = findPermit(String(params.permitNo))
    if (!permit) return error(404, 'NOT_FOUND', `Permit ${String(params.permitNo)} not found`)
    return mutate(permit, request)
  })
}

export function createHandlers() {
  return [
    http.get(`${API}/historian/tags`, () => HttpResponse.json(TAG_CATALOG)),
    http.get(`${API}/historian/tags/latest`, () => HttpResponse.json(getMockDb().plant.snapshot())),
    http.get(`${API}/historian/series`, ({ request }) => {
      const url = new URL(request.url)
      const tags = (url.searchParams.get('tags') ?? '').split(',').filter(Boolean)
      const to = Number(url.searchParams.get('to') ?? Date.now())
      const from = Number(url.searchParams.get('from') ?? to - 15 * 60_000)
      return HttpResponse.json(seriesFor(tags, from, to, url.searchParams.get('bucket') ?? 'raw'))
    }),
    http.get(`${API}/historian/stats`, () => {
      const now = Date.now()
      return HttpResponse.json({ rows: 3600 * 31, tags: 31, firstTs: now - HOUR, lastTs: now, gapsOver5s: 0 })
    }),
    http.get(`${API}/historian/events`, ({ request }) => {
      const limit = Number(new URL(request.url).searchParams.get('limit') ?? 100)
      return HttpResponse.json(getMockDb().events.slice(0, limit))
    }),

    http.get(`${API}/production/kpi/today`, () => {
      const db = getMockDb()
      const values = db.plant.values()
      const hoursToday = Math.max(1, new Date().getHours() + new Date().getMinutes() / 60)
      const crudeFeedT = round(values['C-101.FEED_FLOW'] * hoursToday, 0)
      const shares = { LPG: values['C-101.LPG_FLOW'], NAPHTHA: values['C-101.NAPHTHA_FLOW'], KEROSENE: values['C-101.KERO_FLOW'], DIESEL: values['C-101.DIESEL_FLOW'], RESIDUE: values['C-101.RESID_FLOW'] }
      const feed = values['C-101.FEED_FLOW'] || 1
      const products = Object.fromEntries(Object.entries(shares).map(([key, flow]) => [key, round(flow * hoursToday, 0)])) as Record<keyof typeof shares, number>
      const yieldPct = Object.fromEntries(Object.entries(shares).map(([key, flow]) => [key, round((flow / feed) * 100, 2)])) as Record<keyof typeof shares, number>
      const outT = Object.values(products).reduce((sum, value) => sum + value, 0)
      const imbalancePct = round(((crudeFeedT - outT) / crudeFeedT) * 100, 2)
      const fuelT = round(values['H-101.FUEL_FLOW'] * hoursToday, 1)
      return HttpResponse.json({
        date: new Date().toISOString().slice(0, 10),
        crudeFeedT,
        products,
        yieldPct,
        massBalance: { inT: crudeFeedT, outT: round(outT, 0), lossT: round(crudeFeedT - outT, 1), imbalancePct, alarm: Math.abs(imbalancePct) > 2 },
        energy: { fuelT, fuelIntensity: round((fuelT * 1000) / crudeFeedT, 2) },
      })
    }),
    http.get(`${API}/production/mass-balance`, ({ request }) => {
      const hours = Number(new URL(request.url).searchParams.get('hours') ?? 24)
      const random = createRandom(11)
      const now = Date.now()
      return HttpResponse.json(
        Array.from({ length: hours }, (_, index) => {
          const inT = 450 + random.gaussian(3)
          const imbalancePct = round(0.3 + random.gaussian(0.4) + (getMockDb().plant.scenario.meterFault && index > hours - 3 ? -2.8 : 0), 2)
          return { hour: new Date(now - (hours - index) * HOUR).toISOString(), inT: round(inT, 1), outT: round(inT * (1 - imbalancePct / 100), 1), imbalancePct, alarm: Math.abs(imbalancePct) > 2 }
        }),
      )
    }),
    http.get(`${API}/production/softsensor`, ({ request }) => HttpResponse.json(softSensorSeries(Number(new URL(request.url).searchParams.get('hours') ?? 6)))),
    http.get(`${API}/production/softsensor/latest`, () => {
      const series = softSensorSeries(6)
      const latest = series[series.length - 1]
      const labPoints = series.filter((point) => point.labValue !== null)
      const lastLab = labPoints[labPoints.length - 1]
      const mape = labPoints.reduce((sum, point) => sum + Math.abs(((point.value as number) - (point.labValue as number)) / (point.labValue as number)), 0) / Math.max(1, labPoints.length)
      const errorPct = lastLab ? round(Math.abs(((lastLab.value as number) - (lastLab.labValue as number)) / (lastLab.labValue as number)) * 100, 2) : null
      return HttpResponse.json({
        prediction: { ts: latest.ts, value: latest.value, ciLo: latest.ciLo, ciHi: latest.ciHi, modelVersion: 'softsensor-t95@2' },
        lab: lastLab ? { sampleId: `LAB-${lastLab.ts}`, sampleTs: lastLab.ts, t95: lastLab.labValue, predictedT95: lastLab.value, errorPct } : null,
        errorPct,
        mapePct: round(mape * 100, 2),
        mapeSamples: labPoints.length,
        mapeThresholdPct: 3,
        retrainRecommended: mape * 100 > 3,
      })
    }),
    http.get(`${API}/production/lab-results`, ({ request }) => HttpResponse.json(labResults(Number(new URL(request.url).searchParams.get('limit') ?? 20)))),

    http.get(`${API}/asset/equipment`, () => {
      const db = getMockDb()
      db.refreshEquipmentHealth()
      return HttpResponse.json(db.equipment)
    }),
    http.get(`${API}/asset/equipment/:id`, ({ params }) => {
      const item = getMockDb().equipment.find((candidate) => candidate.id === params.id)
      return item ? HttpResponse.json({ ...item, maintenanceItems: [] }) : error(404, 'NOT_FOUND', 'Equipment not found')
    }),
    http.get(`${API}/asset/equipment/:id/anomalies`, ({ params, request }) =>
      HttpResponse.json(anomalyHistory(String(params.id), Number(new URL(request.url).searchParams.get('hours') ?? 24))),
    ),
    http.get(`${API}/asset/work-orders`, ({ request }) => {
      const status = new URL(request.url).searchParams.get('status')
      const list = getMockDb().workOrders
      return HttpResponse.json(status ? list.filter((wo) => wo.status === status) : list)
    }),
    http.post(`${API}/asset/work-orders`, async ({ request }) => {
      const body = (await request.json()) as CreateWorkOrderRequest
      if (!body.equipmentId || !body.title) return error(400, 'VALIDATION_ERROR', 'equipmentId and title are required')
      const db = getMockDb()
      const now = Date.now()
      const wo = {
        woNo: db.nextWoNo(),
        ...body,
        status: 'DRAFT' as const,
        createdAt: new Date(now).toISOString(),
        createdBy: userFrom(request),
        history: [{ from: null, to: 'DRAFT', by: userFrom(request), at: new Date(now).toISOString(), comment: null }],
      }
      db.workOrders.unshift(wo)
      db.plantEvent('WO_CREATED', 'asset-svc', wo.equipmentId, wo.woNo, `작업오더 생성: ${wo.title}`)
      return HttpResponse.json(wo, { status: 201 })
    }),
    http.get(`${API}/asset/work-orders/:woNo`, ({ params }) => {
      const wo = getMockDb().workOrders.find((candidate) => candidate.woNo === params.woNo)
      return wo ? HttpResponse.json(wo) : error(404, 'NOT_FOUND', 'Work order not found')
    }),
    http.post(`${API}/asset/work-orders/:woNo/transition`, async ({ params, request }) => {
      const db = getMockDb()
      const wo = db.workOrders.find((candidate) => candidate.woNo === params.woNo)
      if (!wo) return error(404, 'NOT_FOUND', 'Work order not found')
      const body = (await request.json()) as WorkOrderTransitionRequest
      const updated = db.transitionWorkOrder(wo, body.action, userFrom(request), body.comment)
      return updated ? HttpResponse.json(updated) : error(409, 'INVALID_STATE', `${body.action} not allowed from ${wo.status}`)
    }),
    http.get(`${API}/asset/reliability`, () =>
      HttpResponse.json([
        { equipmentId: 'P-101', mtbfH: 2190, mttrH: 10.5, availabilityPct: 99.52 },
        { equipmentId: 'P-101B', mtbfH: 3650, mttrH: 8.0, availabilityPct: 99.78 },
        { equipmentId: 'H-101', mtbfH: 4380, mttrH: 22.0, availabilityPct: 99.5 },
        { equipmentId: 'C-101', mtbfH: 8760, mttrH: 36.0, availabilityPct: 99.59 },
      ]),
    ),
    http.get(`${API}/asset/failure-modes/pareto`, () =>
      HttpResponse.json([
        { mode: 'BEARING_WEAR', count: 14 },
        { mode: 'SEAL_LEAK', count: 9 },
        { mode: 'MISALIGNMENT', count: 5 },
        { mode: 'TUBE_FOULING', count: 4 },
        { mode: 'INSTRUMENT_FAULT', count: 3 },
        { mode: 'CAVITATION', count: 2 },
        { mode: 'BURNER_FAULT', count: 2 },
        { mode: 'MOTOR_FAULT', count: 1 },
      ]),
    ),
    http.get(`${API}/asset/pm-plans`, () => HttpResponse.json([])),

    http.get(`${API}/she/permits`, ({ request }) => {
      const status = new URL(request.url).searchParams.get('status')
      const permits = getMockDb().permits.map(withSimops)
      return HttpResponse.json(status ? permits.filter((permit) => permit.status === status) : permits)
    }),
    http.get(`${API}/she/permits/:permitNo`, ({ params }) => {
      const permit = findPermit(String(params.permitNo))
      return permit ? HttpResponse.json(withSimops(permit)) : error(404, 'NOT_FOUND', 'Permit not found')
    }),
    http.post(`${API}/she/permits`, async ({ request }) => {
      const body = (await request.json()) as CreatePermitRequest
      if (!body.equipmentId || !body.workType || !body.description) return error(400, 'VALIDATION_ERROR', 'equipmentId, workType and description are required')
      const db = getMockDb()
      const now = new Date().toISOString()
      const permit: Permit = {
        permitNo: db.nextPermitNo(),
        equipmentId: body.equipmentId,
        workType: body.workType,
        description: body.description,
        status: 'REQUESTED',
        requestedBy: userFrom(request),
        plannedStart: body.plannedStart,
        plannedEnd: body.plannedEnd,
        workOrderNo: body.workOrderNo,
        riskAssessment: null,
        gasTests: [],
        lotoPoints: [],
        simopsConflicts: [],
        history: [{ from: null, to: 'REQUESTED', by: userFrom(request), at: now, comment: null }],
        allowedActions: ['CANCEL'],
        processInstanceKey: `2251799813${Date.now().toString().slice(-6)}`,
      }
      db.permits.unshift(permit)
      withSimops(permit)
      setTimeout(() => {
        if (permit.status !== 'REQUESTED') return
        permit.riskAssessment = riskTemplate(permit.equipmentId, permit.workType)
        db.setPermitStatus(permit, 'RISK_ASSESSED', 'ai-rag')
      }, 1500)
      return HttpResponse.json(permit, { status: 201 })
    }),
    permitRoute('risk-assessment/regenerate', async (permit) => {
      await delay(600)
      permit.riskAssessment = riskTemplate(permit.equipmentId, permit.workType)
      return HttpResponse.json(permit)
    }),
    permitRoute('risk-assessment/confirm', (permit, request) => {
      if (!['REQUESTED', 'RISK_ASSESSED'].includes(permit.status) || !permit.riskAssessment) return error(409, 'INVALID_STATE', `Cannot confirm risk in ${permit.status}`)
      permit.riskAssessment = { ...permit.riskAssessment, confirmed: true }
      getMockDb().setPermitStatus(permit, 'GAS_TEST_PENDING', userFrom(request))
      return HttpResponse.json(permit)
    }),
    permitRoute('gas-tests', async (permit, request) => {
      if (!['GAS_TEST_PENDING', 'LOTO_PENDING', 'APPROVAL_PENDING'].includes(permit.status)) return error(409, 'INVALID_STATE', `Gas test not allowed in ${permit.status}`)
      const body = (await request.json()) as GasTestRequest
      const violations = evaluateGasTest(permit.workType, body)
      const result = violations.length === 0 ? 'PASS' : 'FAIL'
      const measuredAt = new Date().toISOString()
      const id = `GT-${Date.now()}`
      permit.gasTests.push({ id, h2sPpm: body.h2sPpm, lelPct: body.lelPct, o2Pct: body.o2Pct, result, violations, measuredBy: body.measuredBy, measuredAt })
      const db = getMockDb()
      db.plantEvent('GAS_TEST', 'she-svc', permit.equipmentId, permit.permitNo, result === 'PASS' ? '가스측정 적합' : `가스측정 부적합: ${violations.join(', ')}`)
      if (result === 'PASS' && permit.status === 'GAS_TEST_PENDING') db.setPermitStatus(permit, 'LOTO_PENDING', body.measuredBy)
      return HttpResponse.json({ id, result, violations, measuredAt }, { status: 201 })
    }),
    permitRoute('loto', async (permit, request) => {
      if (permit.status !== 'LOTO_PENDING') return error(409, 'INVALID_STATE', `LOTO not allowed in ${permit.status}`)
      const body = (await request.json()) as LotoRequest
      if (!body.points?.length) return error(400, 'VALIDATION_ERROR', 'At least one isolation point is required')
      const verifiedAt = new Date().toISOString()
      permit.lotoPoints = body.points.map((point) => ({ ...point, verifiedBy: body.verifiedBy, verifiedAt }))
      getMockDb().setPermitStatus(permit, 'APPROVAL_PENDING', body.verifiedBy)
      return HttpResponse.json(permit)
    }),
    permitRoute('approve', (permit, request) => {
      const db = getMockDb()
      if (permit.status !== 'APPROVAL_PENDING') return error(409, 'INVALID_STATE', `Cannot approve in ${permit.status}`)
      const latest = permit.gasTests[permit.gasTests.length - 1]
      if (!latest || latest.result !== 'PASS' || Date.now() - Date.parse(latest.measuredAt) > 2 * HOUR) {
        db.setPermitStatus(permit, 'GAS_TEST_PENDING', 'she-svc', '가스측정 유효기간 만료')
        return error(409, 'GAS_TEST_REQUIRED', 'Latest gas test must be PASS within 2 hours', { latestMeasuredAt: latest?.measuredAt ?? null })
      }
      if (permit.lotoPoints.length === 0) return error(409, 'LOTO_REQUIRED', 'LOTO verification is required')
      const conflicts = db.simopsFor(permit)
      if (conflicts.length > 0) return error(409, 'SIMOPS_CONFLICT', `Overlapping permits on ${permit.equipmentId}`, { conflicts })
      db.setPermitStatus(permit, 'APPROVED', userFrom(request))
      return HttpResponse.json(withSimops(permit))
    }),
    permitRoute('reject', async (permit, request) => {
      if (!['APPROVAL_PENDING', 'LOTO_PENDING', 'GAS_TEST_PENDING', 'RISK_ASSESSED', 'REQUESTED'].includes(permit.status)) return error(409, 'INVALID_STATE', `Cannot reject in ${permit.status}`)
      const body = (await request.json().catch(() => ({}))) as { reason?: string }
      getMockDb().setPermitStatus(permit, 'REJECTED', userFrom(request), body.reason ?? null)
      return HttpResponse.json(permit)
    }),
    permitRoute('start', (permit, request) => {
      if (permit.status !== 'APPROVED') return error(409, 'INVALID_STATE', `Cannot start in ${permit.status}`)
      getMockDb().setPermitStatus(permit, 'IN_PROGRESS', userFrom(request))
      return HttpResponse.json(permit)
    }),
    permitRoute('close', (permit, request) => {
      if (permit.status !== 'IN_PROGRESS') return error(409, 'INVALID_STATE', `Cannot close in ${permit.status}`)
      getMockDb().setPermitStatus(permit, 'CLOSED', userFrom(request))
      return HttpResponse.json(permit)
    }),
    permitRoute('cancel', (permit, request) => {
      if (['CLOSED', 'REJECTED', 'CANCELLED', 'IN_PROGRESS'].includes(permit.status)) return error(409, 'INVALID_STATE', `Cannot cancel in ${permit.status}`)
      getMockDb().setPermitStatus(permit, 'CANCELLED', userFrom(request))
      return HttpResponse.json(permit)
    }),
    http.get(`${API}/she/gas/detectors`, () => HttpResponse.json(getMockDb().detectors())),
    http.get(`${API}/she/gas/alarms`, () => HttpResponse.json(getMockDb().alarms)),
    http.post(`${API}/she/gas/alarms/:id/ack`, ({ params, request }) => {
      const alarm = getMockDb().alarms.find((candidate) => candidate.alarmId === params.id)
      if (!alarm) return error(404, 'NOT_FOUND', 'Alarm not found')
      alarm.acknowledged = true
      alarm.ackBy = userFrom(request)
      alarm.ackAt = new Date().toISOString()
      return HttpResponse.json(alarm)
    }),
    http.get(`${API}/she/ppe/violations`, () => HttpResponse.json(getMockDb().ppe)),
    http.get(`${API}/she/ppe/heatmap`, () => {
      const counts = new Map<string, number>()
      for (const violation of getMockDb().ppe) counts.set(violation.zone, (counts.get(violation.zone) ?? 0) + 1)
      counts.set('탱크야드', counts.get('탱크야드') ?? 1)
      return HttpResponse.json([...counts.entries()].map(([zone, count]) => ({ zone, count })))
    }),
    http.get(`${API}/she/incidents`, () => HttpResponse.json([])),
    http.get(`${API}/she/mocs`, () => HttpResponse.json(getMockDb().mocs)),
    http.post(`${API}/she/mocs`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>
      const db = getMockDb()
      const moc = { id: `MOC-${db.mocs.length + 1}`, status: 'REQUESTED', ...body }
      db.mocs.unshift(moc)
      db.plantEvent('MOC', 'she-svc', String(body.equipmentId ?? ''), String(moc.id), String(body.title ?? 'MOC'))
      return HttpResponse.json(moc, { status: 201 })
    }),

    http.get(`${API}/ai/anomaly/status`, () =>
      HttpResponse.json({ model: 'pump-anomaly', version: '3', threshold: 0.6, trainedAt: new Date(Date.now() - 26 * HOUR).toISOString(), metrics: { precision: 0.94, recall: 0.91, f1: 0.925, leadTimeH: 31.2 } }),
    ),
    http.get(`${API}/ai/anomaly/scores/latest`, () => HttpResponse.json(getMockDb().latestScores())),
    http.get(`${API}/ai/anomaly/scores`, ({ request }) => {
      const url = new URL(request.url)
      return HttpResponse.json(scoreHistory(url.searchParams.get('equipmentId') ?? 'P-101', Number(url.searchParams.get('limit') ?? 300)))
    }),
    http.get(`${API}/ai/softsensor/latest`, () => {
      const db = getMockDb()
      const values = db.plant.values()
      const value = t95From(values)
      return HttpResponse.json({
        ts: Date.now(),
        unit: 'CDU-1',
        target: 'NAPHTHA_T95',
        value: round(value, 2),
        ciLo: round(value - 0.9, 2),
        ciHi: round(value + 0.9, 2),
        modelVersion: 'softsensor-t95@2',
        shap: [
          { tag: 'C-101.TOP_TEMP', value: round(0.9 * (values['C-101.TOP_TEMP'] - 121), 2) },
          { tag: 'C-101.NAPHTHA_DRAW_TEMP', value: round(0.6 * (values['C-101.NAPHTHA_DRAW_TEMP'] - 150), 2) },
          { tag: 'C-101.REFLUX_RATIO', value: round(-4 * (values['C-101.REFLUX_RATIO'] - 1.5), 2) },
          { tag: 'C-101.FEED_FLOW', value: round(0.02 * (values['C-101.FEED_FLOW'] - 450), 2) },
          { tag: 'C-101.TOP_PRESS', value: round((values['C-101.TOP_PRESS'] - 1.2) * 1.5, 2) },
        ],
      })
    }),
    http.get(`${API}/ai/softsensor/status`, () =>
      HttpResponse.json({ model: 'softsensor-t95', version: '2', trainedAt: new Date(Date.now() - 50 * HOUR).toISOString(), metrics: { mapePct: 1.12, r2: 0.93, coverage90: 0.91 }, features: 12 }),
    ),
    http.get(`${API}/ai/energy/recommendation`, () => {
      const db = getMockDb()
      const values = db.plant.values()
      return HttpResponse.json(recommendationFor(db.plant.scenario.o2, values['C-101.FEED_FLOW'] || 450))
    }),
    http.post(`${API}/ai/energy/optimize`, async ({ request }) => {
      const body = (await request.json()) as EnergyOptimizeRequest
      await delay(150)
      return HttpResponse.json(recommendationFor(body.o2, body.feedTph, body.fuelTph, body.flueTemp))
    }),
    http.get(`${API}/ai/energy/status`, () => HttpResponse.json({ model: 'heater-eff', version: '1', solver: 'highs', metrics: { r2: 0.97, maeEffPct: 0.21 } })),
    http.get(`${API}/ai/rag/status`, () => HttpResponse.json({ llmProvider: 'ollama', llmModel: 'qwen3:1.7b', embedModel: 'nomic-embed-text', chunks: 7 })),
    http.get(`${API}/ai/rag/documents`, () => HttpResponse.json(RAG_DOCUMENTS)),
    http.post(`${API}/ai/rag/ask`, async ({ request }) => {
      const body = (await request.json()) as { question: string; k?: number }
      const sources = retrieve(body.question, body.k ?? 4)
      return HttpResponse.json({ answer: composeAnswer(body.question, sources), sources, model: 'qwen3:1.7b', grounded: true })
    }),
    http.post(`${API}/ai/rag/ask/stream`, async ({ request }) => {
      const body = (await request.json()) as { question: string; k?: number }
      const sources = retrieve(body.question, body.k ?? 4)
      const answer = composeAnswer(body.question, sources)
      const tokens = answer.match(/\S+\s*|\s+/g) ?? [answer]
      const encoder = new TextEncoder()
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode(`event: sources\ndata: ${JSON.stringify(sources)}\n\n`))
          for (const token of tokens) {
            await delay(18)
            const data = token.split('\n').map((line) => `data: ${line}`).join('\n')
            controller.enqueue(encoder.encode(`event: token\n${data}\n\n`))
          }
          controller.enqueue(encoder.encode('event: done\ndata: \n\n'))
          controller.close()
        },
      })
      return new HttpResponse(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } })
    }),
    http.get(`${API}/ai/vision/status`, () =>
      HttpResponse.json({ model: 'ppe-yolo26n', version: '1', helmetClassifier: 'hsv-heuristic', cameras: [{ id: 'CAM-01', status: 'ONLINE' }, { id: 'CAM-02', status: 'ONLINE' }, { id: 'CAM-03', status: 'ONLINE' }], metrics: { mAP50: 0.81 } }),
    ),
    http.get(`${API}/ai/vision/events`, () => HttpResponse.json(getMockDb().ppe)),
    http.post(`${API}/ai/vision/simulate`, async ({ request }) => {
      const body = (await request.json()) as { cameraId: string; zone: string; scenario: string }
      if (body.scenario === 'COMPLIANT') return HttpResponse.json(null)
      const db = getMockDb()
      const eventId = `PPE-${Date.now()}`
      const violation: PpeViolation = {
        eventId,
        ts: Date.now(),
        cameraId: body.cameraId,
        zone: body.zone,
        violation: 'NO_HELMET',
        confidence: 0.9,
        bbox: [262, 92, 100, 260],
        snapshotUrl: `/api/ai/vision/snapshots/${eventId}.jpg`,
        modelVersion: 'ppe-yolo26n@1',
      }
      db.ppe.unshift(violation)
      db.emit({ kind: 'PPE', ts: violation.ts, payload: { ...violation } })
      return HttpResponse.json(violation)
    }),
    http.get(`${API}/ai/vision/snapshots/:file`, ({ params }) => {
      const eventId = String(params.file).replace(/\.jpg$/, '')
      const violation = getMockDb().ppe.find((candidate) => candidate.eventId === eventId)
      return new HttpResponse(snapshotSvg(violation), { headers: { 'Content-Type': 'image/svg+xml' } })
    }),

    http.get(`${API}/sim/tags`, () => HttpResponse.json(TAG_CATALOG)),
    http.get(`${API}/sim/snapshot`, () => HttpResponse.json(getMockDb().plant.snapshot())),
    http.get(`${API}/sim/state`, () => {
      const db = getMockDb()
      db.plant.advance()
      return HttpResponse.json(db.plant.state())
    }),
    http.post(`${API}/sim/time-scale`, async ({ request }) => {
      const body = (await request.json()) as { scale: number }
      if (!(body.scale >= 1 && body.scale <= 3600)) return error(400, 'VALIDATION_ERROR', 'scale must be 1–3600')
      const plant = getMockDb().plant
      plant.advance()
      plant.timeScale = body.scale
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/setpoints`, async ({ request }) => {
      const body = (await request.json()) as Record<string, number>
      const db = getMockDb()
      db.plant.setSetpoints(body)
      db.plantEvent('SETPOINT', 'process-sim', 'H-101', 'H-101.O2_SP', `설정값 변경 ${JSON.stringify(body)}`)
      return HttpResponse.json(db.plant.state())
    }),
    http.post(`${API}/sim/scenarios/pump-degradation`, async ({ request }) => {
      const body = (await request.json().catch(() => ({}))) as { durationSimHours?: number }
      const plant = getMockDb().plant
      plant.startPumpDegradation(body.durationSimHours ?? 48)
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/scenarios/pump-repair`, () => {
      const plant = getMockDb().plant
      plant.repairPump()
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/scenarios/bypass`, async ({ request }) => {
      const body = (await request.json()) as { active: boolean }
      const plant = getMockDb().plant
      plant.setBypass(Boolean(body.active))
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/scenarios/gas-leak`, async ({ request }) => {
      const body = (await request.json()) as GasLeakRequest
      const plant = getMockDb().plant
      plant.addLeak(body)
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/scenarios/meter-fault`, async ({ request }) => {
      const body = (await request.json()) as { active: boolean }
      const plant = getMockDb().plant
      plant.setMeterFault(Boolean(body.active))
      return HttpResponse.json(plant.state())
    }),
    http.post(`${API}/sim/reset`, () => {
      const plant = getMockDb().plant
      plant.reset()
      return HttpResponse.json(plant.state())
    }),
    http.get(`${API}/sim/lab/latest`, () => HttpResponse.json(labResults(1)[0])),
    http.get(`${API}/sim/lab`, ({ request }) => HttpResponse.json(labResults(Number(new URL(request.url).searchParams.get('limit') ?? 20)))),
  ]
}

