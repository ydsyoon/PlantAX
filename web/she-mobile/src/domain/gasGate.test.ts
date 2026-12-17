import { describe, expect, it } from "vitest";
import { evaluateGasGate, GAS_TEST_VALIDITY_MS, latestGasTestValid, lelLimitFor, parseReading } from "./gasGate";

describe("gas test gate (§7.4)", () => {
  it("passes clean readings for cold work", () => {
    const evaluation = evaluateGasGate({ h2sPpm: 0.4, lelPct: 5, o2Pct: 20.9 }, "COLD");
    expect(evaluation).toMatchObject({ complete: true, result: "PASS", violations: [] });
  });

  it("applies the stricter LEL < 1% limit for HOT work", () => {
    expect(lelLimitFor("HOT")).toBe(1);
    expect(lelLimitFor("CONFINED")).toBe(10);
    const hot = evaluateGasGate({ h2sPpm: 0.4, lelPct: 1.0, o2Pct: 20.9 }, "HOT");
    expect(hot.result).toBe("FAIL");
    expect(hot.violations).toEqual(["LEL 1.0% ≥ 1%"]);
    expect(evaluateGasGate({ h2sPpm: 0.4, lelPct: 0.9, o2Pct: 20.9 }, "HOT").result).toBe("PASS");
  });

  it("uses strict boundaries for H2S and inclusive range for O2", () => {
    expect(evaluateGasGate({ h2sPpm: 10, lelPct: 0, o2Pct: 19.5 }, "COLD").violations).toEqual(["H2S 10.0ppm ≥ 10ppm"]);
    expect(evaluateGasGate({ h2sPpm: 9.99, lelPct: 0, o2Pct: 23.5 }, "COLD").result).toBe("PASS");
    expect(evaluateGasGate({ h2sPpm: 0, lelPct: 0, o2Pct: 19.4 }, "COLD").violations).toEqual(["O2 19.4% < 19.5%"]);
    expect(evaluateGasGate({ h2sPpm: 0, lelPct: 0, o2Pct: 24 }, "COLD").violations).toEqual(["O2 24.0% > 23.5%"]);
  });

  it("reports every violation together", () => {
    const evaluation = evaluateGasGate({ h2sPpm: 15, lelPct: 12, o2Pct: 18 }, "CONFINED");
    expect(evaluation.violations).toEqual(["H2S 15.0ppm ≥ 10ppm", "LEL 12.0% ≥ 10%", "O2 18.0% < 19.5%"]);
    expect(evaluation.checks.map((check) => check.ok)).toEqual([false, false, false]);
  });

  it("previews FAIL early but needs all values for PASS", () => {
    expect(evaluateGasGate({ h2sPpm: 0.1, lelPct: null, o2Pct: 20.9 }, "COLD")).toMatchObject({ complete: false, result: null });
    expect(evaluateGasGate({ h2sPpm: 30, lelPct: null, o2Pct: null }, "COLD")).toMatchObject({ complete: false, result: "FAIL" });
  });

  it("parses localized decimal input", () => {
    expect(parseReading("0,5")).toBe(0.5);
    expect(parseReading(" 20.9 ")).toBe(20.9);
    expect(parseReading("")).toBeNull();
    expect(parseReading("-1")).toBeNull();
    expect(parseReading("abc")).toBeNull();
  });

  it("requires the latest gas test to be PASS within two hours", () => {
    const now = Date.parse("2026-12-17T10:00:00Z");
    const at = (msAgo: number) => new Date(now - msAgo).toISOString();
    expect(latestGasTestValid([], now)).toBe(false);
    expect(latestGasTestValid([{ result: "PASS", measuredAt: at(60_000) }], now)).toBe(true);
    expect(latestGasTestValid([{ result: "PASS", measuredAt: at(GAS_TEST_VALIDITY_MS + 1) }], now)).toBe(false);
    expect(latestGasTestValid([{ result: "PASS", measuredAt: at(120_000) }, { result: "FAIL", measuredAt: at(60_000) }], now)).toBe(false);
  });
});
