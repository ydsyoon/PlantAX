import { TAG_META_BY_NAME, tagsForEquipment } from "./tags";
import type { AnomalyEvent, EquipmentHealth, GasLevel, Severity, VisualSeverity } from "./types";

export const STALE_AFTER_MS = 10_000;
export const BAND_TOLERANCE_RATIO = 0.05;
export const CRITICAL_DEVIATION_RATIO = 1.0;

export const SEVERITY_COLORS: Record<VisualSeverity, string> = {
  NORMAL: "#9aa6b2",
  WARNING: "#f5a524",
  CRITICAL: "#e5484d",
  OFFLINE: "#5b6573"
};

const SEVERITY_RANK: Record<VisualSeverity, number> = { OFFLINE: -1, NORMAL: 0, WARNING: 1, CRITICAL: 2 };

export function maxSeverity(...levels: Array<Severity | undefined | null>): Severity {
  let highest: Severity = "NORMAL";
  for (const level of levels) {
    if (level && SEVERITY_RANK[level] > SEVERITY_RANK[highest]) {
      highest = level;
    }
  }
  return highest;
}

export interface TagDeviation {
  tag: string;
  value: number;
  lo: number;
  hi: number;
  ratio: number;
  severity: Severity;
}

export function tagDeviation(tagName: string, value: number | undefined): TagDeviation | null {
  const meta = TAG_META_BY_NAME.get(tagName);
  if (!meta || value === undefined || Number.isNaN(value)) {
    return null;
  }
  const width = Math.max(meta.hi - meta.lo, Number.EPSILON);
  const tolerance = width * BAND_TOLERANCE_RATIO;
  let outside = 0;
  if (value < meta.lo - tolerance) {
    outside = meta.lo - value;
  } else if (value > meta.hi + tolerance) {
    outside = value - meta.hi;
  }
  const ratio = outside / width;
  const severity: Severity = ratio === 0 ? "NORMAL" : ratio > CRITICAL_DEVIATION_RATIO ? "CRITICAL" : "WARNING";
  return { tag: tagName, value, lo: meta.lo, hi: meta.hi, ratio, severity };
}

export function tagSeverity(tagName: string, value: number | undefined): Severity {
  return tagDeviation(tagName, value)?.severity ?? "NORMAL";
}

export function equipmentTagDeviations(equipmentId: string, values: Record<string, number>): TagDeviation[] {
  return tagsForEquipment(equipmentId)
    .map((meta) => tagDeviation(meta.name, values[meta.name]))
    .filter((deviation): deviation is TagDeviation => deviation !== null && deviation.severity !== "NORMAL");
}

export interface VisualStateInput {
  equipmentId: string;
  values: Record<string, number> | null;
  snapshotTs: number | null;
  now: number;
  health?: EquipmentHealth | null;
  anomaly?: AnomalyEvent | null;
}

export interface EquipmentVisualState {
  severity: VisualSeverity;
  color: string;
  emissiveIntensity: number;
  blink: boolean;
  reasons: string[];
}

export function isTripped(equipmentId: string, values: Record<string, number>): boolean {
  if (equipmentId !== "P-101") {
    return false;
  }
  const flow = values["P-101.FLOW"];
  return flow !== undefined && flow < 1;
}

export function equipmentVisualState(input: VisualStateInput): EquipmentVisualState {
  const { equipmentId, values, snapshotTs, now, health, anomaly } = input;
  if (!values || snapshotTs === null || now - snapshotTs > STALE_AFTER_MS) {
    return { severity: "OFFLINE", color: SEVERITY_COLORS.OFFLINE, emissiveIntensity: 0, blink: false, reasons: ["stale"] };
  }
  const reasons: string[] = [];
  const deviations = equipmentTagDeviations(equipmentId, values);
  for (const deviation of deviations) {
    reasons.push(`tag:${deviation.tag}`);
  }
  const tagLevel = maxSeverity(...deviations.map((deviation) => deviation.severity));
  const anomalyIsFresher = anomaly && (!health || anomaly.ts >= Date.parse(health.updatedAt));
  const modelLevel = anomalyIsFresher ? anomaly.severity : health?.severity;
  if (modelLevel && modelLevel !== "NORMAL") {
    reasons.push(anomalyIsFresher ? "anomaly" : "health");
  }
  const tripped = isTripped(equipmentId, values);
  if (tripped) {
    reasons.push("trip");
  }
  const severity = tripped ? "CRITICAL" : maxSeverity(tagLevel, modelLevel);
  return {
    severity,
    color: SEVERITY_COLORS[severity],
    emissiveIntensity: severity === "CRITICAL" ? 0.85 : severity === "WARNING" ? 0.55 : 0,
    blink: severity === "CRITICAL",
    reasons
  };
}

export interface DetectorVisualState {
  level: GasLevel;
  color: string;
  pulseHz: number;
}

export const GAS_LEVEL_COLORS: Record<GasLevel, string> = {
  NORMAL: "#3ecf8e",
  FIRST: "#f5a524",
  SECOND: "#e5484d"
};

export function detectorVisualState(level: GasLevel): DetectorVisualState {
  return {
    level,
    color: GAS_LEVEL_COLORS[level],
    pulseHz: level === "SECOND" ? 3 : level === "FIRST" ? 1 : 0
  };
}

export function pulseIntensity(pulseHz: number, elapsedSeconds: number): number {
  if (pulseHz <= 0) {
    return 0.35;
  }
  return 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(elapsedSeconds * Math.PI * 2 * pulseHz));
}

export const FUEL_FLOW_MIN_TPH = 7;
export const FUEL_FLOW_MAX_TPH = 11;

export function flameIntensity(fuelFlowTph: number | undefined): number {
  if (fuelFlowTph === undefined || Number.isNaN(fuelFlowTph) || fuelFlowTph <= 0.1) {
    return 0;
  }
  const normalized = (fuelFlowTph - FUEL_FLOW_MIN_TPH) / (FUEL_FLOW_MAX_TPH - FUEL_FLOW_MIN_TPH);
  return Math.min(1, Math.max(0.15, normalized));
}

const HEAT_STOPS: Array<[number, [number, number, number]]> = [
  [0, [62, 207, 142]],
  [0.5, [245, 165, 36]],
  [1, [229, 72, 77]]
];

export function heatColor(count: number, maxCount: number): string {
  const t = maxCount <= 0 ? 0 : Math.min(1, Math.max(0, count / maxCount));
  for (let index = 1; index < HEAT_STOPS.length; index += 1) {
    const [stopT, stopColor] = HEAT_STOPS[index];
    const [prevT, prevColor] = HEAT_STOPS[index - 1];
    if (t <= stopT) {
      const local = (t - prevT) / (stopT - prevT);
      const channel = (i: number) => Math.round(prevColor[i] + (stopColor[i] - prevColor[i]) * local);
      return `#${[channel(0), channel(1), channel(2)].map((c) => c.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return "#e5484d";
}

export function heatOpacity(count: number, maxCount: number): number {
  if (count <= 0 || maxCount <= 0) {
    return 0.12;
  }
  return 0.25 + 0.45 * Math.min(1, count / maxCount);
}
