import type { GasKind, GasLevel } from "./types";

export const GAS_ALARM_THRESHOLDS = {
  H2S: { first: 10, second: 15 },
  LEL: { first: 10, second: 25 },
  O2: { firstLow: 19.5, firstHigh: 23.5, secondLow: 18.0 }
} as const;

const LEVEL_RANK: Record<GasLevel, number> = { NORMAL: 0, FIRST: 1, SECOND: 2 };

export function maxGasLevel(levels: Iterable<GasLevel>): GasLevel {
  let highest: GasLevel = "NORMAL";
  for (const level of levels) {
    if (LEVEL_RANK[level] > LEVEL_RANK[highest]) {
      highest = level;
    }
  }
  return highest;
}

export function gasLevelFor(gas: GasKind, value: number | undefined): GasLevel {
  if (value === undefined || Number.isNaN(value)) {
    return "NORMAL";
  }
  if (gas === "O2") {
    const limits = GAS_ALARM_THRESHOLDS.O2;
    if (value < limits.secondLow) {
      return "SECOND";
    }
    return value < limits.firstLow || value > limits.firstHigh ? "FIRST" : "NORMAL";
  }
  const limits = GAS_ALARM_THRESHOLDS[gas];
  if (value >= limits.second) {
    return "SECOND";
  }
  return value >= limits.first ? "FIRST" : "NORMAL";
}

export function detectorLevelFromReadings(readings: Partial<Record<GasKind, number>>): GasLevel {
  return maxGasLevel([
    gasLevelFor("H2S", readings.H2S),
    gasLevelFor("LEL", readings.LEL),
    gasLevelFor("O2", readings.O2)
  ]);
}

export function detectorReadingsFromTags(detectorId: string, values: Record<string, number>): Partial<Record<GasKind, number>> {
  const readings: Partial<Record<GasKind, number>> = {};
  for (const gas of ["H2S", "LEL", "O2"] as const) {
    const value = values[`${detectorId}.${gas}`];
    if (value !== undefined) {
      readings[gas] = value;
    }
  }
  return readings;
}
