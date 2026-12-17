export type EpochMs = number
export type IsoDateTime = string

export interface ApiErrorBody {
  code: string
  message: string
  details?: Record<string, unknown>
}

export interface TagMeta {
  name: string
  unit: string
  equipment: string
  description: string
  lo: number | null
  hi: number | null
}

export interface TagSnapshot {
  ts: EpochMs
  simClockH: number
  simTimeMs?: number
  values: Record<string, number>
}

export type TagSeries = Record<string, Array<[EpochMs, number]>>

export type SeriesBucket = 'raw' | '10s' | '1m' | '1h'

export interface HistorianStats {
  rows: number
  tags: number
  firstTs: EpochMs
  lastTs: EpochMs
  gapsOver5s: number
}

export type LiveEventKind = 'ANOMALY' | 'GAS_ALARM' | 'PPE' | 'SOFTSENSOR' | 'PLANT_EVENT'

export interface LiveEventEnvelope {
  kind: LiveEventKind
  ts: EpochMs
  payload: Record<string, unknown>
}

export type ProductKey = 'LPG' | 'NAPHTHA' | 'KEROSENE' | 'DIESEL' | 'RESIDUE'

export interface ProductionKpiToday {
  date: string
  crudeFeedT: number
  products: Record<ProductKey, number>
  yieldPct: Record<ProductKey, number>
  massBalance: { inT: number; outT: number; lossT: number; imbalancePct: number; alarm: boolean }
  energy: { fuelT: number; fuelIntensity: number }
}

export interface MassBalanceHour {
  hour: string
  inT: number
  outT: number
  imbalancePct: number
  alarm: boolean
}

export interface SoftSensorPoint {
  ts: EpochMs
  value: number | null
  ciLo: number | null
  ciHi: number | null
  labValue: number | null
}

export interface PredictedSoftSensorPoint extends SoftSensorPoint {
  value: number
  ciLo: number
  ciHi: number
}

export interface SoftSensorLatestResponse {
  prediction: { ts: EpochMs; value: number; ciLo: number; ciHi: number; modelVersion?: string } | null
  lab: { sampleId: string; sampleTs: EpochMs; t95: number; predictedT95?: number | null; errorPct?: number | null } | null
  errorPct: number | null
  mapePct: number | null
  mapeSamples?: number
  mapeThresholdPct?: number
  retrainRecommended?: boolean
}

export interface SoftSensorLatest {
  ts: EpochMs
  value: number
  ciLo: number
  ciHi: number
  labValue: number | null
  labTs: EpochMs | null
  errorPct: number | null
  mapePct: number | null
  modelVersion?: string
}

export interface LabResult {
  sampleId: string
  sampleTs: EpochMs
  simClockH: number
  t95: number
  predictedT95?: number | null
  errorPct?: number | null
}

export interface ShapContribution {
  tag: string
  value: number
}

export interface SoftSensorPrediction {
  ts?: EpochMs
  simClockH?: number
  unit?: string
  target?: string
  value: number
  ciLo: number
  ciHi: number
  shap: ShapContribution[]
  modelVersion?: string
}

export type Severity = 'NORMAL' | 'WARNING' | 'CRITICAL'

export interface EquipmentHealth {
  score: number
  severity: Severity
  rulHours: number | null
  updatedAt: IsoDateTime | EpochMs | null
}

export interface Equipment {
  id: string
  name: string
  iso14224Class: string
  unit: string
  criticality: 'A' | 'B' | 'C' | string
  status: string
  health: EquipmentHealth | null
}

export interface TagContribution {
  tag: string
  value: number
}

export interface AnomalyEvent {
  eventId: string
  ts: EpochMs
  simClockH: number
  equipmentId: string
  score: number
  threshold: number
  severity: Severity
  rulHours: number | null
  contributions: TagContribution[]
  modelVersion: string
}

export interface AnomalyScore {
  equipmentId: string
  score: number
  severity: Severity
  rulHours: number | null
  contributions: TagContribution[]
  ts: EpochMs
  simClockH: number
  threshold?: number
}

export type WorkOrderStatus =
  | 'DRAFT'
  | 'REQUESTED'
  | 'PLANNED'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'EVALUATED'
  | 'REJECTED'
  | 'CANCELLED'

export type WorkOrderAction = 'SUBMIT' | 'PLAN' | 'APPROVE' | 'START' | 'COMPLETE' | 'EVALUATE' | 'REJECT' | 'CANCEL'

export type WorkOrderPriority = 'P1' | 'P2' | 'P3'
export type WorkOrderType = 'CM' | 'PM' | 'PDM'

export interface StatusHistoryEntry {
  from: string | null
  to: string
  by: string
  at: IsoDateTime
  comment?: string | null
}

export interface WorkOrder {
  woNo: string
  equipmentId: string
  title: string
  description?: string
  priority: WorkOrderPriority
  type: WorkOrderType
  status: WorkOrderStatus
  createdAt?: IsoDateTime
  createdBy?: string
  history?: StatusHistoryEntry[]
  allowedActions?: WorkOrderAction[]
}

export interface CreateWorkOrderRequest {
  equipmentId: string
  title: string
  description: string
  priority: WorkOrderPriority
  type: WorkOrderType
}

export interface WorkOrderTransitionRequest {
  action: WorkOrderAction
  comment?: string
}

export interface Reliability {
  equipmentId: string
  mtbfH: number
  mttrH: number
  availabilityPct: number
}

export interface FailureModeCount {
  mode: string
  count: number
}

export type PermitStatus =
  | 'REQUESTED'
  | 'RISK_ASSESSED'
  | 'GAS_TEST_PENDING'
  | 'LOTO_PENDING'
  | 'APPROVAL_PENDING'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'CLOSED'
  | 'REJECTED'
  | 'CANCELLED'

export type WorkType = 'HOT' | 'COLD' | 'CONFINED' | 'ELECTRICAL'

export type PermitAction = 'CONFIRM_RISK' | 'GAS_TEST' | 'LOTO' | 'APPROVE' | 'REJECT' | 'START' | 'CLOSE' | 'CANCEL'

export interface SourceRef {
  docId: string
  title: string
  chunkId: string
}

export interface RiskAssessment {
  hazards: string[]
  controls: string[]
  requiredPpe: string[]
  sources: SourceRef[]
  model: string
  generatedAt: IsoDateTime
  confirmed: boolean
}

export type GasTestResult = 'PASS' | 'FAIL'

export interface GasTest {
  id: string
  h2sPpm: number
  lelPct: number
  o2Pct: number
  result: GasTestResult
  violations: string[]
  measuredBy: string
  measuredAt: IsoDateTime
}

export interface GasTestRequest {
  h2sPpm: number
  lelPct: number
  o2Pct: number
  measuredBy: string
  detectorId: string
}

export interface GasTestResponse {
  id: string
  result: GasTestResult
  violations: string[]
  measuredAt: IsoDateTime
}

export type IsolationType = 'VALVE' | 'ELECTRICAL' | 'BLIND'

export interface LotoPointInput {
  tag: string
  isolationType: IsolationType
  lockNo: string
}

export interface LotoPoint extends LotoPointInput {
  verifiedBy: string
  verifiedAt: IsoDateTime
}

export interface LotoRequest {
  points: LotoPointInput[]
  verifiedBy: string
}

export interface SimopsConflict {
  permitNo: string
  status: PermitStatus
  equipmentId: string
}

export interface Permit {
  permitNo: string
  equipmentId: string
  workType: WorkType
  description: string
  status: PermitStatus
  requestedBy: string
  plannedStart: IsoDateTime
  plannedEnd: IsoDateTime
  workOrderNo: string | null
  riskAssessment: RiskAssessment | null
  gasTests: GasTest[]
  lotoPoints: LotoPoint[]
  simopsConflicts: SimopsConflict[]
  history: StatusHistoryEntry[]
  allowedActions: PermitAction[]
  processInstanceKey?: string | null
}

export interface CreatePermitRequest {
  equipmentId: string
  workType: WorkType
  description: string
  plannedStart: IsoDateTime
  plannedEnd: IsoDateTime
  workOrderNo: string | null
}

export type GasType = 'H2S' | 'LEL' | 'O2'
export type GasLevel = 'NORMAL' | 'FIRST' | 'SECOND'

export interface GasDetector {
  id: string
  location: string
  x: number
  z: number
  readings: Record<GasType, number>
  level: GasLevel
  updatedAt: IsoDateTime | EpochMs
}

export type GasAlarmState = 'RAISED' | 'ESCALATED' | 'CLEARED'

export interface GasAlarm {
  alarmId: string
  ts: EpochMs
  detectorId: string
  gas: GasType
  value: number
  unit: string
  level: Exclude<GasLevel, 'NORMAL'>
  threshold: number
  state: GasAlarmState
  acknowledged?: boolean
  ackBy?: string | null
  ackAt?: IsoDateTime | null
}

export type PpeViolationType = 'NO_HELMET' | 'NO_VEST' | 'RESTRICTED_ZONE'

export interface PpeViolation {
  eventId: string
  ts: EpochMs
  cameraId: string
  zone: string
  violation: PpeViolationType
  confidence: number
  bbox: [number, number, number, number]
  snapshotUrl: string
  modelVersion: string
}

export interface ZoneCount {
  zone: string
  count: number
}

export interface EnergyOperatingPoint {
  o2: number
  fuelTph: number
  efficiencyPct: number
  flueTemp?: number
  coPpm: number
}

export interface EnergyRecommendation {
  ts: EpochMs
  current: EnergyOperatingPoint
  recommended: EnergyOperatingPoint
  savings: { fuelPct: number; fuelTpd: number; krwPerDay: number; co2Tpd: number }
  constraints: { coMaxPpm: number; o2Min: number }
  modelVersion: string
}

export interface EnergyOptimizeRequest {
  o2: number
  fuelTph: number
  flueTemp: number
  feedTph: number
}

export interface RagSource {
  docId: string
  title: string
  chunkId: string
  text: string
  score: number
}

export interface RagAnswer {
  answer: string
  sources: RagSource[]
  model: string
  grounded: boolean
}

export interface RagDocument {
  docId: string
  title: string
  chunks?: number
  category?: string
}

export interface AnomalyModelStatus {
  model: string
  version: string
  threshold: number
  trainedAt: IsoDateTime
  metrics: Record<string, number | string>
}

export interface RagStatus {
  llmProvider: string
  llmModel: string
  embedModel: string
  chunks: number
}

export type GenericStatus = Record<string, unknown>

export interface SimScenarioState {
  pumpDegradation: { active: boolean; progress: number; durationSimHours: number }
  bypass: { active: boolean }
  gasLeaks: Array<{ detectorId: string; gas: GasType; peak: number; durationSimMin: number; elapsedSimMin?: number }>
  meterFault: { active: boolean }
}

export interface SimState {
  timeScale: number
  simClockH: number
  scenarios: SimScenarioState
  setpoints: Record<string, number>
}

export interface GasLeakRequest {
  detectorId: string
  gas: GasType
  peak: number
  durationSimMin: number
}

export interface CreateMocRequest {
  title: string
  equipmentId: string
  changeType: 'SETPOINT' | 'EQUIPMENT' | 'PROCEDURE'
  before: string
  after: string
  reason: string
}

export interface Moc extends CreateMocRequest {
  id: string | number
  status?: string
}
