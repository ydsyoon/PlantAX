import type { EnergyPoint, EnergyResult } from "./types";

export const FUEL_PRICE_KRW_PER_T = 650_000;
export const CO2_FACTOR_T_PER_T = 3.15;
export const CO_MAX_PPM = 100;
export const O2_MIN_PCT = 1.5;
export const HEAT_DUTY_GCAL_PER_T_FEED = 0.19;
export const FUEL_LHV_GCAL_PER_T = 10;

export function heaterEfficiencyPct(o2Pct: number): number {
  if (o2Pct >= 2.0) {
    return 92.0 - 1.7 * (o2Pct - 2.0);
  }
  return 92.0 - 6.0 * (2.0 - o2Pct) ** 2;
}

export function heaterCoPpm(o2Pct: number): number {
  return 30 + 2000 * Math.max(0, 1.8 - o2Pct) ** 2;
}

export function heaterFlueTemp(o2Pct: number): number {
  return 175 + 6 * (o2Pct - 2.0);
}

export function heaterFuelTph(feedTph: number, efficiencyPct: number): number {
  const dutyGcalPerH = feedTph * HEAT_DUTY_GCAL_PER_T_FEED;
  return dutyGcalPerH / (FUEL_LHV_GCAL_PER_T * (efficiencyPct / 100));
}

export function heaterOperatingPoint(o2Pct: number, feedTph: number): EnergyPoint {
  const efficiencyPct = heaterEfficiencyPct(o2Pct);
  return {
    o2: o2Pct,
    fuelTph: heaterFuelTph(feedTph, efficiencyPct),
    efficiencyPct,
    flueTemp: heaterFlueTemp(o2Pct),
    coPpm: heaterCoPpm(o2Pct)
  };
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function evaluateWhatIf(currentO2: number, targetO2: number, feedTph: number, modelVersion = "heater-eff@mock"): EnergyResult {
  const current = heaterOperatingPoint(currentO2, feedTph);
  const target = heaterOperatingPoint(targetO2, feedTph);
  const fuelSavedTph = current.fuelTph - target.fuelTph;
  const fuelTpd = round(fuelSavedTph * 24, 1);
  return {
    ts: Date.now(),
    current: {
      o2: round(current.o2, 2),
      fuelTph: round(current.fuelTph, 2),
      efficiencyPct: round(current.efficiencyPct, 1),
      flueTemp: round(current.flueTemp ?? 0, 0),
      coPpm: round(current.coPpm, 0)
    },
    recommended: {
      o2: round(target.o2, 2),
      fuelTph: round(target.fuelTph, 2),
      efficiencyPct: round(target.efficiencyPct, 1),
      flueTemp: round(target.flueTemp ?? 0, 0),
      coPpm: round(target.coPpm, 0)
    },
    savings: {
      fuelPct: round((fuelSavedTph / current.fuelTph) * 100, 1),
      fuelTpd,
      krwPerDay: Math.round(fuelTpd * FUEL_PRICE_KRW_PER_T),
      co2Tpd: round(fuelTpd * CO2_FACTOR_T_PER_T, 1)
    },
    constraints: { coMaxPpm: CO_MAX_PPM, o2Min: O2_MIN_PCT },
    modelVersion
  };
}

export interface ConstraintCheck {
  coExceeded: boolean;
  o2BelowMin: boolean;
  feasible: boolean;
}

export function checkConstraints(point: EnergyPoint, constraints: EnergyResult["constraints"]): ConstraintCheck {
  const coExceeded = point.coPpm > constraints.coMaxPpm;
  const o2BelowMin = point.o2 < constraints.o2Min;
  return { coExceeded, o2BelowMin, feasible: !coExceeded && !o2BelowMin };
}

export function pumpDegradationShape(progress: number): number {
  const d = Math.min(1, Math.max(0, progress));
  return 0.3 * d + 0.7 * d ** 3;
}

export function pumpVibrationAt(progress: number): number {
  return 2.0 * (1 + 2.55 * pumpDegradationShape(progress));
}
