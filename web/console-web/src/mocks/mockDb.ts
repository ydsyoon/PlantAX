import type {
  AnomalyScore,
  Equipment,
  GasAlarm,
  GasDetector,
  GasLevel,
  GasType,
  LiveEventEnvelope,
  Permit,
  PermitStatus,
  PpeViolation,
  RiskAssessment,
  Severity,
  StatusHistoryEntry,
  WorkOrder,
  WorkOrderStatus,
  WorkType,
} from '../api/types'
import { PERMIT_ACTIONS_BY_STATUS, WORK_ORDER_TRANSITIONS } from '../lib/workflow'
import { degradationShape, MockPlant } from './mockPlant'

const HOUR = 3_600_000
const MINUTE = 60_000

type EventListener = (event: LiveEventEnvelope) => void

function iso(ms: number): string {
  return new Date(ms).toISOString()
}

export function riskTemplate(equipmentId: string, workType: WorkType, model = 'qwen3:1.7b', confirmed = false, now = Date.now()): RiskAssessment {
  const hot = workType === 'HOT'
  return {
    hazards: hot
      ? [`${equipmentId} 잔류 원유 증기에 의한 화재·폭발`, 'H2S 누출 노출', '회전체 협착']
      : workType === 'CONFINED'
        ? ['산소결핍', 'H2S·탄화수소 축적', '구조 지연']
        : workType === 'ELECTRICAL'
          ? ['감전', '아크 플래시', '오조작 기동']
          : [`${equipmentId} 잔압·잔류유 분출`, '중량물 취급', 'H2S 노출'],
    controls: hot
      ? ['배관 배출 및 질소 퍼지', '가연물 11m 이내 제거·소화기 2대 배치', '화재감시자 상주', '연속 가스감지(LEL < 1%)']
      : ['이중 차단·배출(DBB) 격리', '작업 전 가스측정', '2인 1조 작업', '비상연락체계 확인'],
    requiredPpe: hot ? ['안전모', '방염복', '보안면', '휴대용 H2S 감지기'] : ['안전모', '보안경', '내화학 장갑', '휴대용 H2S 감지기'],
    sources: [
      { docId: hot ? 'SOP-HOT-004' : 'SOP-PTW-001', title: hot ? '화기작업 안전 절차' : '작업허가(PTW) 운영 절차', chunkId: hot ? '2' : '1' },
      { docId: 'SOP-GAS-002', title: '가스측정 및 경보 기준 SOP', chunkId: '3' },
      { docId: 'INC-2024-017', title: '원유 이송펌프 베어링 손상 사고사례', chunkId: '2' },
    ],
    model,
    generatedAt: iso(now),
    confirmed,
  }
}

function severityFor(score: number, rulHours: number | null): Severity {
  if (score >= 0.9 || (rulHours !== null && rulHours < 12 && score >= 0.6)) return 'CRITICAL'
  if (score >= 0.6) return 'WARNING'
  return 'NORMAL'
}

export function pumpScoreFromVibration(vibration: number): number {
  return Math.min(0.99, Math.max(0.03, 0.12 + (0.48 * (vibration - 2)) / 0.76))
}

function gasLevelFor(gas: GasType, value: number): GasLevel {
  if (gas === 'H2S') return value >= 15 ? 'SECOND' : value >= 10 ? 'FIRST' : 'NORMAL'
  if (gas === 'LEL') return value >= 25 ? 'SECOND' : value >= 10 ? 'FIRST' : 'NORMAL'
  return value < 18 ? 'SECOND' : value < 19.5 || value > 23.5 ? 'FIRST' : 'NORMAL'
}

function gasThreshold(gas: GasType, level: GasLevel): number {
  if (gas === 'H2S') return level === 'SECOND' ? 15 : 10
  if (gas === 'LEL') return level === 'SECOND' ? 25 : 10
  return level === 'SECOND' ? 18 : 19.5
}

export class MockDb {
  readonly plant: MockPlant
  equipment: Equipment[]
  workOrders: WorkOrder[]
  permits: Permit[]
  alarms: GasAlarm[]
  ppe: PpeViolation[]
  events: LiveEventEnvelope[] = []
  mocs: Array<Record<string, unknown>> = []
  private readonly listeners = new Set<EventListener>()
  private woSeq = 12
  private ptwSeq = 8
  private gasLevels = new Map<string, GasLevel>()
  private lastAnomalyEmit = 0
  private lastSoftSensorEmit = 0
  private lastSeverity: Severity = 'NORMAL'

  constructor(now: number = Date.now()) {
    this.plant = new MockPlant(now)
    this.equipment = [
      { id: 'P-101', name: '원유 이송 펌프', iso14224Class: 'PU', unit: 'CDU-1', criticality: 'A', status: 'RUNNING', health: null },
      { id: 'P-101B', name: '원유 이송 예비 펌프', iso14224Class: 'PU', unit: 'CDU-1', criticality: 'A', status: 'STANDBY', health: { score: 0.08, severity: 'NORMAL', rulHours: null, updatedAt: iso(now) } },
      { id: 'H-101', name: '상압 가열로', iso14224Class: 'FH', unit: 'CDU-1', criticality: 'A', status: 'RUNNING', health: { score: 0.18, severity: 'NORMAL', rulHours: null, updatedAt: iso(now) } },
      { id: 'C-101', name: '상압 증류탑', iso14224Class: 'CL', unit: 'CDU-1', criticality: 'A', status: 'RUNNING', health: { score: 0.12, severity: 'NORMAL', rulHours: null, updatedAt: iso(now) } },
      { id: 'GD-101', name: 'P-101 인근 가스감지기', iso14224Class: 'FG', unit: 'CDU-1', criticality: 'B', status: 'RUNNING', health: null },
      { id: 'GD-102', name: 'H-101 인근 가스감지기', iso14224Class: 'FG', unit: 'CDU-1', criticality: 'B', status: 'RUNNING', health: null },
    ]
    this.workOrders = this.seedWorkOrders(now)
    this.permits = this.seedPermits(now)
    this.alarms = [
      { alarmId: 'ALM-0001', ts: now - 18 * MINUTE, detectorId: 'GD-102', gas: 'H2S', value: 11.2, unit: 'ppm', level: 'FIRST', threshold: 10, state: 'RAISED', acknowledged: false },
    ]
    this.ppe = this.seedPpe(now)
    this.events = this.seedEvents(now)
    this.refreshEquipmentHealth(now)
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  emit(event: LiveEventEnvelope): void {
    this.events = [event, ...this.events].slice(0, 300)
    for (const listener of this.listeners) listener(event)
  }

  plantEvent(type: string, source: string, equipmentId: string, refId: string, message: string, now = Date.now()): void {
    this.emit({ kind: 'PLANT_EVENT', ts: now, payload: { eventId: `EVT-${now}-${Math.round(Math.random() * 1e6)}`, ts: now, type, source, equipmentId, refId, message, payload: {} } })
  }

  currentAnomaly(now = Date.now()): AnomalyScore {
    const values = this.plant.values()
    const vibration = values['P-101.VIB']
    const score = pumpScoreFromVibration(vibration)
    const d = this.plant.degradation()
    const rulHours = this.plant.scenario.pumpActive && score >= 0.45 ? Math.max(0, (1 - d) * this.plant.scenario.pumpDurationH) : null
    const f = degradationShape(d)
    const vibShare = 0.55 + 0.1 * f
    const brgShare = 0.3 - 0.03 * f
    return {
      equipmentId: 'P-101',
      score: Number(score.toFixed(3)),
      severity: severityFor(score, rulHours),
      rulHours: rulHours === null ? null : Number(rulHours.toFixed(1)),
      contributions: [
        { tag: 'P-101.VIB', value: Number(vibShare.toFixed(2)) },
        { tag: 'P-101.BRG_TEMP', value: Number(brgShare.toFixed(2)) },
        { tag: 'P-101.CURRENT', value: Number((1 - vibShare - brgShare).toFixed(2)) },
      ],
      ts: now,
      simClockH: Number(this.plant.simClockH.toFixed(3)),
      threshold: 0.6,
    }
  }

  latestScores(now = Date.now()): AnomalyScore[] {
    const pump = this.currentAnomaly(now)
    const others = ['H-101', 'C-101'].map((equipmentId, index) => ({
      equipmentId,
      score: 0.14 + index * 0.04,
      severity: 'NORMAL' as Severity,
      rulHours: null,
      contributions: equipmentId === 'H-101'
        ? [{ tag: 'H-101.FLUE_TEMP', value: 0.46 }, { tag: 'H-101.O2', value: 0.34 }, { tag: 'H-101.OUTLET_TEMP', value: 0.2 }]
        : [{ tag: 'C-101.TOP_TEMP', value: 0.41 }, { tag: 'C-101.TRAY20_TEMP', value: 0.33 }, { tag: 'C-101.BOTTOM_TEMP', value: 0.26 }],
      ts: now,
      simClockH: pump.simClockH,
      threshold: 0.6,
    }))
    return [pump, ...others]
  }

  refreshEquipmentHealth(now = Date.now()): void {
    const pump = this.currentAnomaly(now)
    const pumpEquipment = this.equipment.find((item) => item.id === 'P-101')
    if (pumpEquipment) {
      pumpEquipment.health = { score: pump.score, severity: pump.severity, rulHours: pump.rulHours, updatedAt: iso(now) }
      pumpEquipment.status = this.plant.degradation() >= 1 ? 'TRIPPED' : 'RUNNING'
    }
  }

  tick(now = Date.now()): void {
    this.refreshEquipmentHealth(now)
    const anomaly = this.currentAnomaly(now)
    const severityChanged = anomaly.severity !== this.lastSeverity
    if (severityChanged || (anomaly.severity !== 'NORMAL' && now - this.lastAnomalyEmit >= 30_000)) {
      this.lastAnomalyEmit = now
      this.emit({
        kind: 'ANOMALY',
        ts: now,
        payload: { eventId: `AN-${now}`, ...anomaly, modelVersion: 'pump-anomaly@3' },
      })
      if (severityChanged && anomaly.severity !== 'NORMAL') this.autoCreatePdmWorkOrder(anomaly.severity, now)
      this.lastSeverity = anomaly.severity
    }
    if (now - this.lastSoftSensorEmit >= 10_000) {
      this.lastSoftSensorEmit = now
      const value = this.t95Now()
      this.emit({ kind: 'SOFTSENSOR', ts: now, payload: { ts: now, unit: 'CDU-1', target: 'NAPHTHA_T95', value: Number(value.toFixed(2)), ciLo: Number((value - 0.9).toFixed(2)), ciHi: Number((value + 0.9).toFixed(2)), modelVersion: 'softsensor-t95@2' } })
    }
    const values = this.plant.values()
    for (const detector of ['GD-101', 'GD-102']) {
      for (const gas of ['H2S', 'LEL', 'O2'] as GasType[]) {
        const value = values[`${detector}.${gas}`]
        const level = gasLevelFor(gas, value)
        const key = `${detector}.${gas}`
        const previous = this.gasLevels.get(key) ?? 'NORMAL'
        if (level === previous) continue
        this.gasLevels.set(key, level)
        const state = level === 'NORMAL' ? 'CLEARED' : previous === 'NORMAL' ? 'RAISED' : 'ESCALATED'
        const alarm: GasAlarm = {
          alarmId: `ALM-${now}-${key}`,
          ts: now,
          detectorId: detector,
          gas,
          value: Number(value.toFixed(1)),
          unit: gas === 'H2S' ? 'ppm' : '%',
          level: level === 'NORMAL' ? (previous as Exclude<GasLevel, 'NORMAL'>) : level,
          threshold: gasThreshold(gas, level === 'NORMAL' ? previous : level),
          state,
          acknowledged: false,
        }
        this.alarms = this.alarms.filter((existing) => !(existing.detectorId === detector && existing.gas === gas))
        if (state !== 'CLEARED') this.alarms.unshift(alarm)
        this.emit({ kind: 'GAS_ALARM', ts: now, payload: { ...alarm } })
      }
    }
  }

  t95Now(): number {
    const values = this.plant.values()
    return 168 + 0.9 * (values['C-101.TOP_TEMP'] - 121) + 0.6 * (values['C-101.NAPHTHA_DRAW_TEMP'] - 150) - 4 * (values['C-101.REFLUX_RATIO'] - 1.5) + 0.02 * (values['C-101.FEED_FLOW'] - 450)
  }

  detectors(now = Date.now()): GasDetector[] {
    const values = this.plant.values()
    const positions: Record<string, { x: number; z: number; location: string }> = {
      'GD-101': { x: 12.5, z: -3, location: 'P-101 인근' },
      'GD-102': { x: -6, z: 6, location: 'H-101 버너 하부' },
    }
    return Object.entries(positions).map(([id, position]) => {
      const readings = { H2S: Number(values[`${id}.H2S`].toFixed(1)), LEL: Number(values[`${id}.LEL`].toFixed(1)), O2: Number(values[`${id}.O2`].toFixed(1)) }
      const levels = (Object.keys(readings) as GasType[]).map((gas) => gasLevelFor(gas, readings[gas]))
      const level: GasLevel = levels.includes('SECOND') ? 'SECOND' : levels.includes('FIRST') ? 'FIRST' : id === 'GD-102' && this.alarms.some((alarm) => alarm.detectorId === id) ? 'FIRST' : 'NORMAL'
      return { id, ...position, readings, level, updatedAt: iso(now) }
    })
  }

  private seedWorkOrders(now: number): WorkOrder[] {
    const history = (steps: Array<[WorkOrderStatus | null, WorkOrderStatus, string, number, string?]>): StatusHistoryEntry[] =>
      steps.map(([from, to, by, offsetH, comment]) => ({ from, to, by, at: iso(now - offsetH * HOUR), comment: comment ?? null }))
    const make = (woNo: string, equipmentId: string, title: string, status: WorkOrderStatus, priority: WorkOrder['priority'], type: WorkOrder['type'], steps: Parameters<typeof history>[0]): WorkOrder => ({
      woNo,
      equipmentId,
      title,
      description: `${title} — ${equipmentId}`,
      priority,
      type,
      status,
      createdAt: steps[0] ? iso(now - steps[0][3] * HOUR) : iso(now),
      createdBy: steps[0]?.[2] ?? 'system',
      history: history(steps),
    })
    return [
      make('WO-2026-0007', 'P-101', 'P-101 베어링 진동 상승 예지보전 점검', 'APPROVED', 'P2', 'PDM', [
        [null, 'DRAFT', 'asset-svc', 20, 'AI 이상감지(WARNING) 자동 생성'],
        ['DRAFT', 'REQUESTED', 'mt1', 18],
        ['REQUESTED', 'PLANNED', 'mt1', 12, '베어링·씰 자재 확보'],
        ['PLANNED', 'APPROVED', 'admin1', 6],
      ]),
      make('WO-2026-0008', 'H-101', 'H-101 버너 팁 청소', 'PLANNED', 'P3', 'PM', [
        [null, 'DRAFT', 'mt1', 40],
        ['DRAFT', 'REQUESTED', 'mt1', 39],
        ['REQUESTED', 'PLANNED', 'mt1', 30],
      ]),
      make('WO-2026-0009', 'C-101', 'C-101 탑정 압력계 교정', 'REQUESTED', 'P3', 'PM', [
        [null, 'DRAFT', 'op1', 10],
        ['DRAFT', 'REQUESTED', 'op1', 9],
      ]),
      make('WO-2026-0010', 'P-101B', 'P-101B 예비펌프 정기 시운전', 'IN_PROGRESS', 'P2', 'PM', [
        [null, 'DRAFT', 'mt1', 30],
        ['DRAFT', 'REQUESTED', 'mt1', 29],
        ['REQUESTED', 'PLANNED', 'mt1', 26],
        ['PLANNED', 'APPROVED', 'admin1', 24],
        ['APPROVED', 'IN_PROGRESS', 'mt1', 2],
      ]),
      make('WO-2026-0011', 'GD-102', 'GD-102 H2S 센서 교체', 'DRAFT', 'P1', 'CM', [[null, 'DRAFT', 'op1', 1, '1차 경보 반복 발생']]),
      make('WO-2026-0004', 'H-101', 'H-101 배가스 O2 분석계 수리', 'COMPLETED', 'P2', 'CM', [
        [null, 'DRAFT', 'op1', 140],
        ['DRAFT', 'REQUESTED', 'op1', 139],
        ['REQUESTED', 'PLANNED', 'mt1', 130],
        ['PLANNED', 'APPROVED', 'admin1', 128],
        ['APPROVED', 'IN_PROGRESS', 'mt1', 100],
        ['IN_PROGRESS', 'COMPLETED', 'mt1', 96],
      ]),
      make('WO-2026-0002', 'P-101', 'P-101 메커니컬 씰 누설 수리', 'EVALUATED', 'P1', 'CM', [
        [null, 'DRAFT', 'op1', 400],
        ['DRAFT', 'REQUESTED', 'op1', 399],
        ['REQUESTED', 'PLANNED', 'mt1', 396],
        ['PLANNED', 'APPROVED', 'admin1', 395],
        ['APPROVED', 'IN_PROGRESS', 'mt1', 390],
        ['IN_PROGRESS', 'COMPLETED', 'mt1', 380],
        ['COMPLETED', 'EVALUATED', 'admin1', 300, 'MTTR 10h'],
      ]),
      make('WO-2026-0005', 'C-101', 'C-101 환류 펌프 점검', 'CANCELLED', 'P3', 'PM', [
        [null, 'DRAFT', 'mt1', 200],
        ['DRAFT', 'CANCELLED', 'mt1', 199, '중복 요청'],
      ]),
    ]
  }

  private seedPermits(now: number): Permit[] {
    const base = (permitNo: string, equipmentId: string, workType: WorkType, description: string, status: PermitStatus, startOffsetH: number, durationH: number, requestedBy: string): Permit => ({
      permitNo,
      equipmentId,
      workType,
      description,
      status,
      requestedBy,
      plannedStart: iso(now + startOffsetH * HOUR),
      plannedEnd: iso(now + (startOffsetH + durationH) * HOUR),
      workOrderNo: null,
      riskAssessment: riskTemplate(equipmentId, workType, 'qwen3:1.7b', !['REQUESTED', 'RISK_ASSESSED'].includes(status), now - 3 * HOUR),
      gasTests: [],
      lotoPoints: [],
      simopsConflicts: [],
      history: [{ from: null, to: 'REQUESTED', by: requestedBy, at: iso(now - 4 * HOUR), comment: null }],
      allowedActions: PERMIT_ACTIONS_BY_STATUS[status],
      processInstanceKey: `22517998136852${permitNo.slice(-2)}`,
    })
    const flow = (permit: Permit, steps: Array<[PermitStatus, string, number]>) => {
      let from: PermitStatus = 'REQUESTED'
      for (const [to, by, offsetH] of steps) {
        permit.history.push({ from, to, by, at: iso(now - offsetH * HOUR), comment: null })
        from = to
      }
      return permit
    }
    const passTest = (offsetMin: number, by = 'sm1') => ({ id: `GT-${offsetMin}`, h2sPpm: 0.4, lelPct: 0, o2Pct: 20.9, result: 'PASS' as const, violations: [], measuredBy: by, measuredAt: iso(now - offsetMin * MINUTE) })
    const loto = (equipmentId: string, offsetMin: number) => [
      { tag: `${equipmentId}-MV-01`, isolationType: 'VALVE' as const, lockNo: 'L-0101', verifiedBy: 'mt1', verifiedAt: iso(now - offsetMin * MINUTE) },
      { tag: `${equipmentId}-MCC`, isolationType: 'ELECTRICAL' as const, lockNo: 'L-0102', verifiedBy: 'mt1', verifiedAt: iso(now - offsetMin * MINUTE) },
    ]

    const ptw1 = flow(base('PTW-2026-0001', 'P-101', 'HOT', 'P-101 베어링 교체를 위한 커플링 절단·용접', 'APPROVAL_PENDING', 0.5, 6, 'mt1'), [
      ['RISK_ASSESSED', 'ai-rag', 3.9],
      ['GAS_TEST_PENDING', 'sm1', 3],
      ['LOTO_PENDING', 'sm1', 1],
      ['APPROVAL_PENDING', 'mt1', 0.5],
    ])
    ptw1.workOrderNo = 'WO-2026-0007'
    ptw1.gasTests = [
      { id: 'GT-11', h2sPpm: 15, lelPct: 0.5, o2Pct: 20.8, result: 'FAIL', violations: ['H2S 15.0ppm ≥ 10ppm'], measuredBy: 'sm1', measuredAt: iso(now - 80 * MINUTE) },
      passTest(55),
    ]
    ptw1.lotoPoints = loto('P-101', 35)

    const ptw2 = flow(base('PTW-2026-0002', 'P-101', 'COLD', 'P-101 흡입 스트레이너 청소', 'IN_PROGRESS', -1, 5, 'op1'), [
      ['RISK_ASSESSED', 'ai-rag', 5],
      ['GAS_TEST_PENDING', 'sm1', 4.5],
      ['LOTO_PENDING', 'sm1', 4],
      ['APPROVAL_PENDING', 'mt1', 3],
      ['APPROVED', 'pa1', 2],
      ['IN_PROGRESS', 'op1', 1],
    ])
    ptw2.gasTests = [passTest(260, 'op1')]
    ptw2.lotoPoints = loto('P-101', 240)

    const ptw3 = flow(base('PTW-2026-0003', 'H-101', 'COLD', 'H-101 연소공기 댐퍼 점검', 'GAS_TEST_PENDING', 2, 3, 'mt1'), [
      ['RISK_ASSESSED', 'ai-rag', 3.8],
      ['GAS_TEST_PENDING', 'sm1', 2],
    ])

    const ptw4 = flow(base('PTW-2026-0004', 'C-101', 'COLD', 'C-101 탑정 압력계 교체', 'APPROVAL_PENDING', 1, 2, 'op1'), [
      ['RISK_ASSESSED', 'ai-rag', 6],
      ['GAS_TEST_PENDING', 'sm1', 5],
      ['LOTO_PENDING', 'sm1', 4],
      ['APPROVAL_PENDING', 'op1', 3.5],
    ])
    ptw4.gasTests = [passTest(250)]
    ptw4.lotoPoints = loto('C-101', 220)
    ptw4.workOrderNo = 'WO-2026-0009'

    const ptw5 = flow(base('PTW-2026-0005', 'C-101', 'CONFINED', 'C-101 하부 맨홀 내부 점검', 'RISK_ASSESSED', 24, 8, 'mt1'), [['RISK_ASSESSED', 'ai-rag', 3.9]])

    const ptw6 = flow(base('PTW-2026-0006', 'H-101', 'ELECTRICAL', 'H-101 송풍기 모터 단자 점검', 'CLOSED', -30, 4, 'mt1'), [
      ['RISK_ASSESSED', 'ai-rag', 34],
      ['GAS_TEST_PENDING', 'sm1', 33],
      ['LOTO_PENDING', 'sm1', 32],
      ['APPROVAL_PENDING', 'mt1', 31.5],
      ['APPROVED', 'pa1', 31],
      ['IN_PROGRESS', 'mt1', 30],
      ['CLOSED', 'mt1', 26],
    ])
    ptw6.gasTests = [passTest(32 * 60)]

    const ptw7 = flow(base('PTW-2026-0007', 'P-101B', 'HOT', 'P-101B 배관 용접 보수', 'REJECTED', -10, 4, 'mt1'), [
      ['RISK_ASSESSED', 'ai-rag', 14],
      ['GAS_TEST_PENDING', 'sm1', 13],
      ['LOTO_PENDING', 'sm1', 12.5],
      ['APPROVAL_PENDING', 'mt1', 12],
      ['REJECTED', 'pa1', 11],
    ])
    ptw7.history[ptw7.history.length - 1].comment = '화재감시자 미배정'

    const permits = [ptw1, ptw2, ptw3, ptw4, ptw5, ptw6, ptw7]
    for (const permit of permits) {
      permit.allowedActions = PERMIT_ACTIONS_BY_STATUS[permit.status]
      permit.simopsConflicts = this.simopsFor(permit, permits)
    }
    return permits
  }

  private seedPpe(now: number): PpeViolation[] {
    const rows: Array<[string, string, PpeViolation['violation'], number, number]> = [
      ['CAM-01', 'P-101 정비구역', 'NO_HELMET', 0.91, 12],
      ['CAM-02', 'H-101 버너 데크', 'NO_VEST', 0.84, 48],
      ['CAM-01', 'P-101 정비구역', 'NO_HELMET', 0.87, 95],
      ['CAM-03', 'C-101 하부', 'RESTRICTED_ZONE', 0.78, 180],
      ['CAM-01', 'P-101 정비구역', 'NO_VEST', 0.81, 320],
      ['CAM-02', 'H-101 버너 데크', 'NO_HELMET', 0.89, 610],
    ]
    return rows.map(([cameraId, zone, violation, confidence, offsetMin], index) => {
      const eventId = `PPE-${String(index + 1).padStart(4, '0')}`
      return {
        eventId,
        ts: now - offsetMin * MINUTE,
        cameraId,
        zone,
        violation,
        confidence,
        bbox: [250 + index * 12, 90, 120, 260] as [number, number, number, number],
        snapshotUrl: `/api/ai/vision/snapshots/${eventId}.jpg`,
        modelVersion: 'ppe-yolo26n@1',
      }
    })
  }

  private seedEvents(now: number): LiveEventEnvelope[] {
    const events: LiveEventEnvelope[] = [
      { kind: 'PLANT_EVENT', ts: now - 20 * HOUR, payload: { type: 'WO_CREATED', source: 'asset-svc', equipmentId: 'P-101', refId: 'WO-2026-0007', message: '예지보전 작업오더 초안 생성' } },
      { kind: 'GAS_ALARM', ts: now - 18 * MINUTE, payload: { ...this.alarms[0] } },
      { kind: 'PLANT_EVENT', ts: now - 80 * MINUTE, payload: { type: 'GAS_TEST', source: 'she-svc', equipmentId: 'P-101', refId: 'PTW-2026-0001', message: '가스측정 부적합: H2S 15.0ppm ≥ 10ppm' } },
      { kind: 'PLANT_EVENT', ts: now - 30 * MINUTE, payload: { type: 'PTW_STATUS', source: 'she-svc', equipmentId: 'P-101', refId: 'PTW-2026-0001', message: 'LOTO 확인 → 승인 대기' } },
      ...this.ppe.slice(0, 2).map((violation) => ({ kind: 'PPE' as const, ts: violation.ts, payload: { ...violation } })),
      { kind: 'ANOMALY', ts: now - 5 * MINUTE, payload: { eventId: 'AN-seed', ...this.currentAnomaly(now - 5 * MINUTE), modelVersion: 'pump-anomaly@3' } },
    ]
    return events.sort((left, right) => right.ts - left.ts)
  }

  simopsFor(permit: Permit, all: Permit[] = this.permits) {
    const start = Date.parse(permit.plannedStart)
    const end = Date.parse(permit.plannedEnd)
    return all
      .filter((other) => other.permitNo !== permit.permitNo && other.equipmentId === permit.equipmentId && ['APPROVED', 'IN_PROGRESS'].includes(other.status))
      .filter((other) => Date.parse(other.plannedStart) < end && start < Date.parse(other.plannedEnd))
      .map((other) => ({ permitNo: other.permitNo, status: other.status, equipmentId: other.equipmentId }))
  }

  nextWoNo(): string {
    this.woSeq += 1
    return `WO-2026-${String(this.woSeq).padStart(4, '0')}`
  }

  nextPermitNo(): string {
    this.ptwSeq += 1
    return `PTW-2026-${String(this.ptwSeq).padStart(4, '0')}`
  }

  autoCreatePdmWorkOrder(severity: Severity, now: number): void {
    const open = this.workOrders.some((wo) => wo.equipmentId === 'P-101' && wo.type === 'PDM' && !['COMPLETED', 'EVALUATED', 'CANCELLED', 'REJECTED'].includes(wo.status))
    if (open) return
    const woNo = this.nextWoNo()
    this.workOrders.unshift({
      woNo,
      equipmentId: 'P-101',
      title: 'P-101 이상징후 예지보전 점검',
      description: `AI 이상감지(${severity}) 자동 생성`,
      priority: severity === 'CRITICAL' ? 'P1' : 'P2',
      type: 'PDM',
      status: 'DRAFT',
      createdAt: iso(now),
      createdBy: 'asset-svc',
      history: [{ from: null, to: 'DRAFT', by: 'asset-svc', at: iso(now), comment: 'asset.anomaly 자동 생성' }],
    })
    this.plantEvent('WO_CREATED', 'asset-svc', 'P-101', woNo, '예지보전 작업오더 초안 생성', now)
  }

  transitionWorkOrder(wo: WorkOrder, action: string, by: string, comment: string | undefined): WorkOrder | null {
    const target = WORK_ORDER_TRANSITIONS[wo.status]?.[action as keyof (typeof WORK_ORDER_TRANSITIONS)[WorkOrderStatus]]
    if (!target) return null
    wo.history = [...(wo.history ?? []), { from: wo.status, to: target, by, at: iso(Date.now()), comment: comment ?? null }]
    wo.status = target
    this.plantEvent('WO_STATUS', 'asset-svc', wo.equipmentId, wo.woNo, `${action} → ${target}`)
    return wo
  }

  setPermitStatus(permit: Permit, to: PermitStatus, by: string, comment: string | null = null): void {
    permit.history.push({ from: permit.status, to, by, at: iso(Date.now()), comment })
    permit.status = to
    permit.allowedActions = PERMIT_ACTIONS_BY_STATUS[to]
    this.plantEvent('PTW_STATUS', 'she-svc', permit.equipmentId, permit.permitNo, `${permit.permitNo} → ${to}`)
  }
}

let activeDb: MockDb | null = null

export function getMockDb(): MockDb {
  activeDb ??= new MockDb()
  return activeDb
}

export function resetMockDb(now: number = Date.now()): MockDb {
  activeDb = new MockDb(now)
  return activeDb
}
