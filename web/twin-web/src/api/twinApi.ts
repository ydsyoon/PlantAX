import type { ApiClient } from "./http";
import type {
  EnergyResult,
  EnergyWhatIfRequest,
  Equipment,
  GasDetector,
  LiveEnvelope,
  PermitSummary,
  SimState,
  TagMeta,
  TagSnapshot,
  WorkOrder
} from "../domain/types";

export const CLOSED_WORK_ORDER_STATUSES = new Set(["COMPLETED", "EVALUATED", "REJECTED", "CANCELLED"]);
export const CLOSED_PERMIT_STATUSES = new Set(["CLOSED", "REJECTED", "CANCELLED"]);

export const O2_SETPOINT_TAG = "H-101.O2_SP";
export const WHAT_IF_O2_MIN = 1.5;
export const WHAT_IF_O2_MAX = 5.0;

export function clampO2(o2: number): number {
  const clamped = Math.min(WHAT_IF_O2_MAX, Math.max(WHAT_IF_O2_MIN, o2));
  return Math.round(clamped * 10) / 10;
}

export function buildWhatIfRequest(o2: number, values: Record<string, number> | null | undefined): EnergyWhatIfRequest {
  const source = values ?? {};
  return {
    o2: clampO2(o2),
    fuelTph: source["H-101.FUEL_FLOW"] ?? 9.65,
    flueTemp: source["H-101.FLUE_TEMP"] ?? 187,
    feedTph: source["C-101.FEED_FLOW"] ?? 450
  };
}

export function openWorkOrdersFor(equipmentId: string, workOrders: WorkOrder[]): WorkOrder[] {
  return workOrders.filter((wo) => wo.equipmentId === equipmentId && !CLOSED_WORK_ORDER_STATUSES.has(wo.status));
}

export function openPermitsFor(equipmentId: string, permits: PermitSummary[]): PermitSummary[] {
  return permits.filter((permit) => permit.equipmentId === equipmentId && !CLOSED_PERMIT_STATUSES.has(permit.status));
}

export function createTwinApi(client: ApiClient) {
  return {
    tagMeta: () => client.get<TagMeta[]>("/api/historian/tags"),
    latestTags: () => client.get<TagSnapshot>("/api/historian/tags/latest"),
    recentEvents: (limit = 100) => client.get<LiveEnvelope[]>(`/api/historian/events?limit=${limit}`),
    equipment: () => client.get<Equipment[]>("/api/asset/equipment"),
    workOrders: () => client.get<WorkOrder[]>("/api/asset/work-orders"),
    permits: () => client.get<PermitSummary[]>("/api/she/permits"),
    gasDetectors: () => client.get<GasDetector[]>("/api/she/gas/detectors"),
    simState: () => client.get<SimState>("/api/sim/state"),
    energyRecommendation: () => client.get<EnergyResult>("/api/ai/energy/recommendation"),
    optimizeEnergy: (request: EnergyWhatIfRequest) => client.post<EnergyResult>("/api/ai/energy/optimize", request),
    applyO2Setpoint: (o2: number) => client.post<SimState>("/api/sim/setpoints", { [O2_SETPOINT_TAG]: clampO2(o2) })
  };
}

export type TwinApi = ReturnType<typeof createTwinApi>;
