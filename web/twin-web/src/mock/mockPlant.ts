import { gasLevelFor } from "../domain/gas";
import { heaterCoPpm, heaterEfficiencyPct, heaterFlueTemp, heaterFuelTph, pumpDegradationShape } from "../domain/heaterModel";
import type {
  AnomalyEvent,
  Equipment,
  GasAlarm,
  GasKind,
  GasLevel,
  LiveEnvelope,
  PermitSummary,
  Severity,
  SimState,
  TagSnapshot,
  WorkOrder
} from "../domain/types";
import { TAG_META_BY_NAME } from "../domain/tags";
import { equipmentFixtures, eventHistoryFixtures, permitFixtures, workOrderFixtures } from "./fixtures";
import { gaussianFrom, mulberry32 } from "./random";

export interface GasLeak {
  detectorId: string;
  gas: GasKind;
  peak: number;
  startH: number;
  durationH: number;
}

export interface MockPlantOptions {
  seed?: number;
  timeScale?: number;
  initialPumpProgress?: number;
  now?: number;
  scheduledLeaks?: boolean;
}

const GAS_UNITS: Record<GasKind, string> = { H2S: "ppm", LEL: "%LEL", O2: "%" };
const GAS_THRESHOLDS: Record<GasKind, Record<GasLevel, number>> = {
  H2S: { NORMAL: 10, FIRST: 10, SECOND: 15 },
  LEL: { NORMAL: 10, FIRST: 10, SECOND: 25 },
  O2: { NORMAL: 19.5, FIRST: 19.5, SECOND: 18 }
};
const BASE_GAS: Record<GasKind, number> = { H2S: 0.3, LEL: 0.2, O2: 20.85 };
const LEAK_PLAN: Array<Pick<GasLeak, "detectorId" | "gas" | "peak">> = [
  { detectorId: "GD-101", gas: "H2S", peak: 18 },
  { detectorId: "GD-102", gas: "LEL", peak: 14 }
];
const PUMP_FAILED_HOLD_MS = 90_000;
const ANOMALY_REPEAT_MS = 30_000;
const LEAK_INTERVAL_H = 12;

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(idCounter += 1)}`;

export class MockPlant {
  timeScale: number;
  simClockH = 0;
  o2Setpoint = 4.0;
  o2Actual = 4.0;
  feedSetpoint = 450;
  pumpProgress: number;
  pumpActive = true;
  pumpDurationSimHours = 48;
  pumpFailedAt: number | null = null;
  leaks: GasLeak[] = [];
  nextLeakAtH = 0.4;
  leakIndex = 0;
  scheduledLeaks: boolean;
  lastValues: Record<string, number> = {};
  lastTs: number;
  anomalySeverity: Severity = "NORMAL";
  lastAnomaly: AnomalyEvent | null = null;
  lastAnomalyEmitAt = 0;
  gasLevels: Record<string, GasLevel> = {};
  equipment: Equipment[];
  workOrders: WorkOrder[];
  permits: PermitSummary[];
  events: LiveEnvelope[];
  private readonly gaussian: () => number;

  constructor(options: MockPlantOptions = {}) {
    const now = options.now ?? Date.now();
    this.timeScale = options.timeScale ?? 240;
    this.pumpProgress = options.initialPumpProgress ?? 0.22;
    this.scheduledLeaks = options.scheduledLeaks ?? true;
    this.gaussian = gaussianFrom(mulberry32(options.seed ?? 42));
    this.lastTs = now;
    this.equipment = equipmentFixtures(now);
    this.workOrders = workOrderFixtures(now);
    this.permits = permitFixtures(now);
    this.events = eventHistoryFixtures(now);
    this.lastValues = this.computeValues();
  }

  private noisy(tagName: string, value: number, sigmaOverride?: number): number {
    const meta = TAG_META_BY_NAME.get(tagName);
    const sigma = sigmaOverride ?? (meta ? 0.02 * (meta.hi - meta.lo) : 0);
    return value + this.gaussian() * sigma;
  }

  private gasValue(detectorId: string, gas: GasKind): number {
    let value = BASE_GAS[gas];
    for (const leak of this.leaks) {
      if (leak.detectorId !== detectorId || leak.gas !== gas) {
        continue;
      }
      const elapsedH = this.simClockH - leak.startH;
      const rampH = 5 / 60;
      let fraction: number;
      if (elapsedH < 0 || elapsedH > leak.durationH) {
        fraction = 0;
      } else if (elapsedH < rampH) {
        fraction = elapsedH / rampH;
      } else if (elapsedH > leak.durationH - rampH) {
        fraction = (leak.durationH - elapsedH) / rampH;
      } else {
        fraction = 1;
      }
      value = gas === "O2" ? value - (value - leak.peak) * fraction : value + (leak.peak - value) * fraction;
    }
    return Math.max(0, this.noisy(`${detectorId}.${gas}`, value));
  }

  computeValues(): Record<string, number> {
    const feed = this.noisy("C-101.FEED_FLOW", this.feedSetpoint);
    const yieldBasis = feed * 0.997;
    const efficiency = heaterEfficiencyPct(this.o2Actual);
    const fuel = heaterFuelTph(feed, efficiency);
    const shape = pumpDegradationShape(this.pumpProgress);
    const failed = this.pumpFailedAt !== null;
    const values: Record<string, number> = {
      "C-101.FEED_FLOW": feed,
      "C-101.TOP_TEMP": this.noisy("C-101.TOP_TEMP", 121),
      "C-101.TOP_PRESS": this.noisy("C-101.TOP_PRESS", 1.2),
      "C-101.REFLUX_FLOW": this.noisy("C-101.REFLUX_FLOW", 102),
      "C-101.REFLUX_RATIO": this.noisy("C-101.REFLUX_RATIO", 1.5),
      "C-101.TRAY10_TEMP": this.noisy("C-101.TRAY10_TEMP", 180),
      "C-101.TRAY20_TEMP": this.noisy("C-101.TRAY20_TEMP", 250),
      "C-101.BOTTOM_TEMP": this.noisy("C-101.BOTTOM_TEMP", 345),
      "C-101.NAPHTHA_DRAW_TEMP": this.noisy("C-101.NAPHTHA_DRAW_TEMP", 150),
      "C-101.LPG_FLOW": this.noisy("C-101.LPG_FLOW", yieldBasis * 0.025),
      "C-101.NAPHTHA_FLOW": this.noisy("C-101.NAPHTHA_FLOW", yieldBasis * 0.15),
      "C-101.KERO_FLOW": this.noisy("C-101.KERO_FLOW", yieldBasis * 0.12),
      "C-101.DIESEL_FLOW": this.noisy("C-101.DIESEL_FLOW", yieldBasis * 0.25),
      "C-101.RESID_FLOW": this.noisy("C-101.RESID_FLOW", yieldBasis * 0.455),
      "H-101.OUTLET_TEMP": this.noisy("H-101.OUTLET_TEMP", 360),
      "H-101.FUEL_FLOW": this.noisy("H-101.FUEL_FLOW", fuel),
      "H-101.O2": this.noisy("H-101.O2", this.o2Actual, 0.03),
      "H-101.FLUE_TEMP": this.noisy("H-101.FLUE_TEMP", heaterFlueTemp(this.o2Actual)),
      "H-101.CO": Math.max(0, this.noisy("H-101.CO", heaterCoPpm(this.o2Actual), 1.5)),
      "H-101.EFFICIENCY": this.noisy("H-101.EFFICIENCY", efficiency, 0.05),
      "P-101.FLOW": failed ? 0 : feed,
      "P-101.DISCH_PRESS": failed ? this.noisy("P-101.DISCH_PRESS", 2.1) : this.noisy("P-101.DISCH_PRESS", 15),
      "P-101.VIB": failed ? 7.1 : 2.0 * (1 + 2.55 * shape) + this.gaussian() * 0.05,
      "P-101.BRG_TEMP": this.noisy("P-101.BRG_TEMP", 65 + 25 * shape),
      "P-101.CURRENT": failed ? 0 : this.noisy("P-101.CURRENT", 120 + 8 * shape)
    };
    for (const detectorId of ["GD-101", "GD-102"]) {
      for (const gas of ["H2S", "LEL", "O2"] as const) {
        values[`${detectorId}.${gas}`] = this.gasValue(detectorId, gas);
      }
    }
    return values;
  }

  snapshot(): TagSnapshot {
    return { ts: this.lastTs, simClockH: this.simClockH, values: { ...this.lastValues } };
  }

  state(): SimState {
    return {
      timeScale: this.timeScale,
      simClockH: this.simClockH,
      scenarios: {
        pumpDegradation: { active: this.pumpActive, progress: this.pumpProgress, durationSimHours: this.pumpDurationSimHours },
        bypass: { active: false },
        gasLeaks: this.leaks.map((leak) => ({ ...leak })),
        meterFault: { active: false }
      },
      setpoints: { "H-101.O2_SP": this.o2Setpoint, "C-101.FEED_SP": this.feedSetpoint }
    };
  }

  setSetpoints(setpoints: Record<string, number>): SimState {
    const o2 = setpoints["H-101.O2_SP"];
    if (typeof o2 === "number" && Number.isFinite(o2)) {
      this.o2Setpoint = Math.min(6, Math.max(1, o2));
    }
    const feed = setpoints["C-101.FEED_SP"];
    if (typeof feed === "number" && Number.isFinite(feed)) {
      this.feedSetpoint = feed;
    }
    return this.state();
  }

  triggerLeak(detectorId: string, gas: GasKind, peak: number, durationSimMin: number): void {
    this.leaks.push({ detectorId, gas, peak, startH: this.simClockH, durationH: durationSimMin / 60 });
  }

  repairPump(): void {
    this.pumpProgress = 0;
    this.pumpFailedAt = null;
    this.pumpActive = true;
  }

  tick(now: number): LiveEnvelope[] {
    const elapsedRealS = Math.max(0, (now - this.lastTs) / 1000);
    const elapsedH = (elapsedRealS * this.timeScale) / 3600;
    this.lastTs = now;
    this.simClockH += elapsedH;
    const tauH = 10 / 60;
    this.o2Actual += (this.o2Setpoint - this.o2Actual) * (1 - Math.exp(-elapsedH / tauH));
    if (this.pumpActive && this.pumpFailedAt === null) {
      this.pumpProgress = Math.min(1, this.pumpProgress + elapsedH / this.pumpDurationSimHours);
      if (this.pumpProgress >= 1) {
        this.pumpFailedAt = now;
      }
    } else if (this.pumpFailedAt !== null && now - this.pumpFailedAt > PUMP_FAILED_HOLD_MS) {
      this.repairPump();
      this.pumpProgress = 0.22;
    }
    if (this.scheduledLeaks && this.simClockH >= this.nextLeakAtH) {
      const plan = LEAK_PLAN[this.leakIndex % LEAK_PLAN.length];
      this.triggerLeak(plan.detectorId, plan.gas, plan.peak, 120);
      this.leakIndex += 1;
      this.nextLeakAtH = this.simClockH + LEAK_INTERVAL_H;
    }
    this.leaks = this.leaks.filter((leak) => this.simClockH - leak.startH <= leak.durationH + 0.05);
    this.lastValues = this.computeValues();
    const emitted = [...this.evaluateGasAlarms(now), ...this.evaluateAnomaly(now)];
    this.events = [...emitted, ...this.events].slice(0, 200);
    return emitted;
  }

  private evaluateGasAlarms(now: number): LiveEnvelope[] {
    const envelopes: LiveEnvelope[] = [];
    for (const detectorId of ["GD-101", "GD-102"]) {
      for (const gas of ["H2S", "LEL", "O2"] as const) {
        const key = `${detectorId}:${gas}`;
        const value = this.lastValues[`${detectorId}.${gas}`];
        const level = gasLevelFor(gas, value);
        const previous = this.gasLevels[key] ?? "NORMAL";
        if (level === previous) {
          continue;
        }
        this.gasLevels[key] = level;
        const state: GasAlarm["state"] = level === "NORMAL" ? "CLEARED" : previous === "FIRST" && level === "SECOND" ? "ESCALATED" : "RAISED";
        const alarm: GasAlarm = {
          alarmId: nextId("gas"),
          ts: now,
          detectorId,
          gas,
          value: Number(value.toFixed(1)),
          unit: GAS_UNITS[gas],
          level,
          threshold: GAS_THRESHOLDS[gas][level],
          state
        };
        envelopes.push({ kind: "GAS_ALARM", ts: now, payload: alarm });
      }
    }
    return envelopes;
  }

  private evaluateAnomaly(now: number): LiveEnvelope[] {
    const vib = this.lastValues["P-101.VIB"];
    const failed = this.pumpFailedAt !== null;
    const score = failed ? 1 : Math.min(1, Math.max(0, (0.6 * (vib - 2.0)) / 0.76));
    const rulHours = failed ? 0 : (1 - this.pumpProgress) * this.pumpDurationSimHours;
    const severity: Severity = score >= 0.9 || rulHours < 12 ? "CRITICAL" : score >= 0.6 ? "WARNING" : "NORMAL";
    const changed = severity !== this.anomalySeverity;
    const repeat = severity !== "NORMAL" && now - this.lastAnomalyEmitAt >= ANOMALY_REPEAT_MS;
    if (!changed && !repeat) {
      return [];
    }
    const anomaly: AnomalyEvent = {
      eventId: nextId("anom"),
      ts: now,
      simClockH: this.simClockH,
      equipmentId: "P-101",
      score: Number(score.toFixed(3)),
      threshold: 0.6,
      severity,
      rulHours: Number(rulHours.toFixed(1)),
      contributions: [
        { tag: "P-101.VIB", value: 0.61 },
        { tag: "P-101.BRG_TEMP", value: 0.27 },
        { tag: "P-101.CURRENT", value: 0.12 }
      ],
      modelVersion: "pump-anomaly@mock"
    };
    this.anomalySeverity = severity;
    this.lastAnomaly = anomaly;
    this.lastAnomalyEmitAt = now;
    this.updateEquipmentHealth(anomaly);
    const envelopes: LiveEnvelope[] = [{ kind: "ANOMALY", ts: now, payload: anomaly }];
    if (changed && severity !== "NORMAL") {
      const workOrder = this.ensurePdmWorkOrder(severity, now);
      if (workOrder) {
        envelopes.push({
          kind: "PLANT_EVENT",
          ts: now,
          payload: {
            eventId: nextId("evt"),
            ts: now,
            type: "WO_CREATED",
            source: "asset-svc",
            equipmentId: "P-101",
            refId: workOrder.woNo,
            message: "예지보전 작업오더 초안 생성",
            payload: {}
          }
        });
      }
    }
    return envelopes;
  }

  private updateEquipmentHealth(anomaly: AnomalyEvent): void {
    this.equipment = this.equipment.map((item) =>
      item.id === anomaly.equipmentId
        ? {
            ...item,
            status: anomaly.score >= 1 ? "TRIPPED" : "RUNNING",
            health: { score: anomaly.score, severity: anomaly.severity, rulHours: anomaly.rulHours, updatedAt: new Date(anomaly.ts).toISOString() }
          }
        : item
    );
  }

  private ensurePdmWorkOrder(severity: Severity, now: number): WorkOrder | null {
    const open = this.workOrders.some((wo) => wo.equipmentId === "P-101" && wo.type === "PDM" && !["COMPLETED", "EVALUATED", "REJECTED", "CANCELLED"].includes(wo.status));
    if (open) {
      return null;
    }
    const sequence = this.workOrders.length + 6;
    const workOrder: WorkOrder = {
      woNo: `WO-2026-${String(sequence).padStart(4, "0")}`,
      equipmentId: "P-101",
      title: "P-101 예지보전 점검(이상탐지)",
      status: "DRAFT",
      priority: severity === "CRITICAL" ? "P1" : "P2",
      type: "PDM",
      createdAt: new Date(now).toISOString()
    };
    this.workOrders = [workOrder, ...this.workOrders];
    return workOrder;
  }
}
