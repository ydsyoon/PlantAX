import type { GasTestResult, WorkType } from "./types";

export const GAS_GATE = {
  h2sMaxPpm: 10,
  lelMaxPct: 10,
  lelMaxPctHotWork: 1,
  o2MinPct: 19.5,
  o2MaxPct: 23.5
} as const;

export interface GasReadingsInput {
  h2sPpm: number | null;
  lelPct: number | null;
  o2Pct: number | null;
}

export type GasCheckId = "H2S" | "LEL" | "O2";

export interface GasCheck {
  gas: GasCheckId;
  value: number | null;
  ok: boolean | null;
  limit: string;
}

export interface GasGateEvaluation {
  complete: boolean;
  result: GasTestResult | null;
  violations: string[];
  checks: GasCheck[];
}

export function lelLimitFor(workType: WorkType): number {
  return workType === "HOT" ? GAS_GATE.lelMaxPctHotWork : GAS_GATE.lelMaxPct;
}

const isNumber = (value: number | null): value is number => value !== null && Number.isFinite(value);
const fixed = (value: number) => value.toFixed(1);

export function evaluateGasGate(readings: GasReadingsInput, workType: WorkType): GasGateEvaluation {
  const lelLimit = lelLimitFor(workType);
  const violations: string[] = [];
  const checks: GasCheck[] = [];

  const h2s = readings.h2sPpm;
  const h2sOk = isNumber(h2s) ? h2s < GAS_GATE.h2sMaxPpm : null;
  if (h2sOk === false) {
    violations.push(`H2S ${fixed(h2s as number)}ppm ≥ ${GAS_GATE.h2sMaxPpm}ppm`);
  }
  checks.push({ gas: "H2S", value: h2s, ok: h2sOk, limit: `< ${GAS_GATE.h2sMaxPpm} ppm` });

  const lel = readings.lelPct;
  const lelOk = isNumber(lel) ? lel < lelLimit : null;
  if (lelOk === false) {
    violations.push(`LEL ${fixed(lel as number)}% ≥ ${lelLimit}%`);
  }
  checks.push({ gas: "LEL", value: lel, ok: lelOk, limit: `< ${lelLimit} %` });

  const o2 = readings.o2Pct;
  let o2Ok: boolean | null = null;
  if (isNumber(o2)) {
    if (o2 < GAS_GATE.o2MinPct) {
      violations.push(`O2 ${fixed(o2)}% < ${GAS_GATE.o2MinPct}%`);
      o2Ok = false;
    } else if (o2 > GAS_GATE.o2MaxPct) {
      violations.push(`O2 ${fixed(o2)}% > ${GAS_GATE.o2MaxPct}%`);
      o2Ok = false;
    } else {
      o2Ok = true;
    }
  }
  checks.push({ gas: "O2", value: o2, ok: o2Ok, limit: `${GAS_GATE.o2MinPct}–${GAS_GATE.o2MaxPct} %` });

  const complete = checks.every((check) => check.ok !== null);
  const result: GasTestResult | null = violations.length > 0 ? "FAIL" : complete ? "PASS" : null;
  return { complete, result, violations, checks };
}

export function parseReading(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (normalized === "") {
    return null;
  }
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export const GAS_TEST_VALIDITY_MS = 2 * 60 * 60 * 1000;

export function latestGasTestValid(tests: Array<{ result: GasTestResult; measuredAt: string }>, now: number): boolean {
  const latest = [...tests].sort((a, b) => Date.parse(b.measuredAt) - Date.parse(a.measuredAt))[0];
  return !!latest && latest.result === "PASS" && now - Date.parse(latest.measuredAt) <= GAS_TEST_VALIDITY_MS;
}
