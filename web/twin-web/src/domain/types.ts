export type Severity = "NORMAL" | "WARNING" | "CRITICAL";
export type VisualSeverity = Severity | "OFFLINE";
export type GasLevel = "NORMAL" | "FIRST" | "SECOND";
export type GasKind = "H2S" | "LEL" | "O2";

export interface TagSnapshot {
  ts: number;
  simClockH: number;
  values: Record<string, number>;
}

export interface TagMeta {
  name: string;
  unit: string;
  equipment: string;
  description: string;
  lo: number;
  hi: number;
}

export interface TagContribution {
  tag: string;
  value: number;
}

export interface AnomalyEvent {
  eventId?: string;
  ts: number;
  simClockH?: number;
  equipmentId: string;
  score: number;
  threshold?: number;
  severity: Severity;
  rulHours: number | null;
  contributions: TagContribution[];
  modelVersion?: string;
}

export interface GasAlarm {
  alarmId: string;
  ts: number;
  detectorId: string;
  gas: GasKind;
  value: number;
  unit: string;
  level: GasLevel;
  threshold: number;
  state: "RAISED" | "ESCALATED" | "CLEARED";
}

export interface PpeViolation {
  eventId: string;
  ts: number;
  cameraId: string;
  zone: string;
  violation: "NO_HELMET" | "NO_VEST" | "RESTRICTED_ZONE";
  confidence: number;
}

export interface SoftSensorEstimate {
  ts: number;
  target: string;
  value: number;
  ciLo: number;
  ciHi: number;
  modelVersion: string;
}

export interface PlantEvent {
  eventId: string;
  ts: number;
  type: string;
  source: string;
  equipmentId?: string;
  refId?: string;
  message: string;
  payload?: Record<string, unknown>;
}

export type LiveEventKind = "ANOMALY" | "GAS_ALARM" | "PPE" | "SOFTSENSOR" | "PLANT_EVENT";

export interface LiveEnvelope {
  kind: LiveEventKind;
  ts: number;
  payload: unknown;
}

export interface EquipmentHealth {
  score: number;
  severity: Severity;
  rulHours: number | null;
  updatedAt: string;
}

export interface Equipment {
  id: string;
  name: string;
  iso14224Class: string;
  unit: string;
  criticality: string;
  status: string;
  health: EquipmentHealth | null;
}

export interface GasDetector {
  id: string;
  location: string;
  x: number;
  z: number;
  readings: Partial<Record<GasKind, number>>;
  level: GasLevel;
  updatedAt: string;
}

export interface WorkOrder {
  woNo: string;
  equipmentId: string;
  title: string;
  description?: string;
  status: string;
  priority: "P1" | "P2" | "P3";
  type: "CM" | "PM" | "PDM";
  createdAt?: string;
}

export interface PermitSummary {
  permitNo: string;
  equipmentId: string;
  workType: "HOT" | "COLD" | "CONFINED" | "ELECTRICAL";
  description: string;
  status: string;
  plannedStart?: string;
  plannedEnd?: string;
}

export interface EnergyPoint {
  o2: number;
  fuelTph: number;
  efficiencyPct: number;
  flueTemp?: number;
  coPpm: number;
}

export interface EnergyResult {
  ts?: number;
  current: EnergyPoint;
  recommended: EnergyPoint;
  savings: { fuelPct: number; fuelTpd: number; krwPerDay: number; co2Tpd: number };
  constraints: { coMaxPpm: number; o2Min: number };
  modelVersion: string;
}

export interface EnergyWhatIfRequest {
  o2: number;
  fuelTph: number;
  flueTemp: number;
  feedTph: number;
}

export interface SimState {
  timeScale: number;
  simClockH: number;
  scenarios: {
    pumpDegradation: { active: boolean; progress: number; durationSimHours: number };
    bypass: { active: boolean };
    gasLeaks: unknown[];
    meterFault: { active: boolean };
  };
  setpoints: Record<string, number>;
}
