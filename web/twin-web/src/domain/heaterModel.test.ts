import { describe, expect, it } from "vitest";
import { checkConstraints, evaluateWhatIf, heaterCoPpm, heaterEfficiencyPct, pumpVibrationAt } from "./heaterModel";

describe("heater model (§2.1)", () => {
  it("matches the efficiency and CO curves", () => {
    expect(heaterEfficiencyPct(4)).toBeCloseTo(88.6, 5);
    expect(heaterEfficiencyPct(2)).toBe(92);
    expect(heaterEfficiencyPct(1.5)).toBeCloseTo(90.5, 5);
    expect(heaterCoPpm(2)).toBe(30);
    expect(heaterCoPpm(1.5)).toBeCloseTo(210, 5);
  });

  it("reproduces the ai-energy reference savings for O2 4.0 → 2.0", () => {
    const result = evaluateWhatIf(4.0, 2.0, 450);
    expect(result.current.fuelTph).toBeCloseTo(9.65, 2);
    expect(result.recommended.fuelTph).toBeCloseTo(9.29, 2);
    expect(result.savings.fuelPct).toBeCloseTo(3.7, 1);
    expect(result.savings.fuelTpd).toBeCloseTo(8.6, 1);
    expect(result.savings.krwPerDay).toBe(5_590_000);
    expect(result.savings.co2Tpd).toBeCloseTo(27.1, 1);
  });

  it("flags infeasible what-if points", () => {
    const low = evaluateWhatIf(4.0, 1.5, 450);
    expect(checkConstraints(low.recommended, low.constraints)).toEqual({ coExceeded: true, o2BelowMin: false, feasible: false });
    const ok = evaluateWhatIf(4.0, 2.5, 450);
    expect(checkConstraints(ok.recommended, ok.constraints).feasible).toBe(true);
  });

  it("reaches the 7.1 mm/s failure vibration at d=1 and ≈2.76 at d=0.375", () => {
    expect(pumpVibrationAt(1)).toBeCloseTo(7.1, 5);
    expect(pumpVibrationAt(0.375)).toBeCloseTo(2.76, 2);
  });
});
