import type { HttpClient } from './http'
import { toSoftSensorLatest } from '../lib/metrics'
import { readServerSentEvents } from './sse'
import type {
  AnomalyEvent,
  AnomalyModelStatus,
  AnomalyScore,
  CreatePermitRequest,
  CreateWorkOrderRequest,
  EnergyOptimizeRequest,
  EnergyRecommendation,
  Equipment,
  FailureModeCount,
  GasAlarm,
  GasDetector,
  GasLeakRequest,
  GasTestRequest,
  GasTestResponse,
  GenericStatus,
  HistorianStats,
  LabResult,
  LiveEventEnvelope,
  LotoRequest,
  Moc,
  CreateMocRequest,
  MassBalanceHour,
  Permit,
  PermitStatus,
  PpeViolation,
  ProductionKpiToday,
  RagDocument,
  RagSource,
  RagStatus,
  Reliability,
  SeriesBucket,
  SimState,
  SoftSensorLatest,
  SoftSensorLatestResponse,
  SoftSensorPoint,
  SoftSensorPrediction,
  TagMeta,
  TagSeries,
  TagSnapshot,
  WorkOrder,
  WorkOrderStatus,
  WorkOrderTransitionRequest,
  ZoneCount,
} from './types'

export interface SeriesQuery {
  tags: string[]
  from?: number
  to?: number
  bucket?: SeriesBucket
}

export interface RagStreamHandlers {
  onToken: (token: string) => void
  onSources: (sources: RagSource[]) => void
  onDone?: () => void
}

function encode(value: string): string {
  return encodeURIComponent(value)
}

export function createPlantaxApi(http: HttpClient) {
  return {
    http,
    historian: {
      tags: () => http.get<TagMeta[]>('/api/historian/tags'),
      latest: () => http.get<TagSnapshot>('/api/historian/tags/latest'),
      series: (query: SeriesQuery) =>
        http.get<TagSeries>('/api/historian/series', {
          tags: query.tags,
          from: query.from,
          to: query.to,
          bucket: query.bucket,
        }),
      stats: (from?: number, to?: number) => http.get<HistorianStats>('/api/historian/stats', { from, to }),
      events: (limit = 100) => http.get<LiveEventEnvelope[]>('/api/historian/events', { limit }),
    },
    production: {
      kpiToday: () => http.get<ProductionKpiToday>('/api/production/kpi/today'),
      massBalance: (hours = 24) => http.get<MassBalanceHour[]>('/api/production/mass-balance', { hours }),
      softSensor: (hours = 6) => http.get<SoftSensorPoint[]>('/api/production/softsensor', { hours }),
      softSensorLatest: async (): Promise<SoftSensorLatest | null> => toSoftSensorLatest(await http.get<SoftSensorLatestResponse>('/api/production/softsensor/latest')),
      labResults: (limit = 20) => http.get<LabResult[]>('/api/production/lab-results', { limit }),
    },
    asset: {
      equipment: () => http.get<Equipment[]>('/api/asset/equipment'),
      equipmentDetail: (id: string) => http.get<Equipment & Record<string, unknown>>(`/api/asset/equipment/${encode(id)}`),
      anomalies: (id: string, hours = 24) => http.get<AnomalyEvent[]>(`/api/asset/equipment/${encode(id)}/anomalies`, { hours }),
      workOrders: (status?: WorkOrderStatus) => http.get<WorkOrder[]>('/api/asset/work-orders', { status }),
      workOrder: (woNo: string) => http.get<WorkOrder>(`/api/asset/work-orders/${encode(woNo)}`),
      createWorkOrder: (request: CreateWorkOrderRequest) => http.post<WorkOrder>('/api/asset/work-orders', request),
      transitionWorkOrder: (woNo: string, request: WorkOrderTransitionRequest) =>
        http.post<WorkOrder>(`/api/asset/work-orders/${encode(woNo)}/transition`, request),
      reliability: () => http.get<Reliability[]>('/api/asset/reliability'),
      failureModePareto: () => http.get<FailureModeCount[]>('/api/asset/failure-modes/pareto'),
    },
    she: {
      permits: (status?: PermitStatus) => http.get<Permit[]>('/api/she/permits', { status }),
      permit: (permitNo: string) => http.get<Permit>(`/api/she/permits/${encode(permitNo)}`),
      createPermit: (request: CreatePermitRequest) => http.post<Permit>('/api/she/permits', request),
      regenerateRisk: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/risk-assessment/regenerate`),
      confirmRisk: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/risk-assessment/confirm`),
      gasTest: (permitNo: string, request: GasTestRequest) =>
        http.post<GasTestResponse>(`/api/she/permits/${encode(permitNo)}/gas-tests`, request),
      loto: (permitNo: string, request: LotoRequest) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/loto`, request),
      approve: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/approve`),
      reject: (permitNo: string, reason: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/reject`, { reason }),
      start: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/start`),
      close: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/close`),
      cancel: (permitNo: string) => http.post<Permit>(`/api/she/permits/${encode(permitNo)}/cancel`),
      gasDetectors: () => http.get<GasDetector[]>('/api/she/gas/detectors'),
      gasAlarms: (active = true) => http.get<GasAlarm[]>('/api/she/gas/alarms', { active }),
      ackGasAlarm: (alarmId: string) => http.post<GasAlarm>(`/api/she/gas/alarms/${encode(alarmId)}/ack`),
      ppeViolations: (hours = 24) => http.get<PpeViolation[]>('/api/she/ppe/violations', { hours }),
      ppeHeatmap: () => http.get<ZoneCount[]>('/api/she/ppe/heatmap'),
      createMoc: (request: CreateMocRequest) => http.post<Moc>('/api/she/mocs', request),
    },
    ai: {
      anomalyStatus: () => http.get<AnomalyModelStatus>('/api/ai/anomaly/status'),
      anomalyLatest: () => http.get<AnomalyScore[]>('/api/ai/anomaly/scores/latest'),
      anomalyScores: (equipmentId: string, limit = 300) => http.get<AnomalyScore[]>('/api/ai/anomaly/scores', { equipmentId, limit }),
      softSensorLatest: () => http.get<SoftSensorPrediction>('/api/ai/softsensor/latest'),
      softSensorStatus: () => http.get<GenericStatus>('/api/ai/softsensor/status'),
      energyRecommendation: () => http.get<EnergyRecommendation>('/api/ai/energy/recommendation'),
      energyOptimize: (request: EnergyOptimizeRequest) => http.post<EnergyRecommendation>('/api/ai/energy/optimize', request),
      energyStatus: () => http.get<GenericStatus>('/api/ai/energy/status'),
      ragStatus: () => http.get<RagStatus>('/api/ai/rag/status'),
      ragDocuments: () => http.get<RagDocument[]>('/api/ai/rag/documents'),
      visionStatus: () => http.get<GenericStatus>('/api/ai/vision/status'),
      visionSimulate: (cameraId: string, zone: string, scenario: 'NO_HELMET' | 'COMPLIANT') =>
        http.post<PpeViolation | null>('/api/ai/vision/simulate', { cameraId, zone, scenario }),
      snapshotUrl: (snapshotUrl: string) => (/^https?:/.test(snapshotUrl) ? snapshotUrl : `${http.baseUrl}${snapshotUrl}`),
      async askStream(question: string, handlers: RagStreamHandlers, signal?: AbortSignal, k = 4): Promise<void> {
        const response = await http.postStream('/api/ai/rag/ask/stream', { question, k }, signal)
        if (!response.body) throw new Error('Streaming response has no body')
        for await (const message of readServerSentEvents(response.body)) {
          if (message.event === 'token') handlers.onToken(message.data)
          else if (message.event === 'sources') handlers.onSources(JSON.parse(message.data) as RagSource[])
          else if (message.event === 'done') break
        }
        handlers.onDone?.()
      },
    },
    sim: {
      state: () => http.get<SimState>('/api/sim/state'),
      setTimeScale: (scale: number) => http.post<SimState>('/api/sim/time-scale', { scale }),
      setSetpoints: (setpoints: Record<string, number>) => http.post<SimState>('/api/sim/setpoints', setpoints),
      pumpDegradation: (durationSimHours: number) => http.post<SimState>('/api/sim/scenarios/pump-degradation', { durationSimHours }),
      pumpRepair: () => http.post<SimState>('/api/sim/scenarios/pump-repair'),
      bypass: (active: boolean) => http.post<SimState>('/api/sim/scenarios/bypass', { active }),
      gasLeak: (request: GasLeakRequest) => http.post<SimState>('/api/sim/scenarios/gas-leak', request),
      meterFault: (active: boolean) => http.post<SimState>('/api/sim/scenarios/meter-fault', { active }),
      reset: () => http.post<SimState>('/api/sim/reset'),
    },
  }
}

export type PlantaxApi = ReturnType<typeof createPlantaxApi>
