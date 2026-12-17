import { describe, expect, it } from "vitest";
import {
  detectorVisualState,
  equipmentVisualState,
  flameIntensity,
  heatColor,
  heatOpacity,
  pulseIntensity,
  SEVERITY_COLORS,
  STALE_AFTER_MS,
  tagDeviation,
  tagSeverity
} from "./visualState";
import type { AnomalyEvent } from "./types";

const NOW = 1_765_000_000_000;

const normalPump = {
  "P-101.FLOW": 450,
  "P-101.DISCH_PRESS": 15,
  "P-101.VIB": 2.0,
  "P-101.BRG_TEMP": 65,
  "P-101.CURRENT": 120
};

const anomaly = (severity: AnomalyEvent["severity"], ts = NOW): AnomalyEvent => ({
  ts,
  equipmentId: "P-101",
  score: severity === "NORMAL" ? 0.1 : 0.82,
  severity,
  rulHours: 29.4,
  contributions: []
});

describe("tag deviation", () => {
  it("treats values inside the band and small noise as normal", () => {
    expect(tagSeverity("P-101.VIB", 2.1)).toBe("NORMAL");
    expect(tagSeverity("P-101.VIB", 2.32)).toBe("NORMAL");
  });

  it("flags values outside the band as warning, and far outside as critical", () => {
    expect(tagSeverity("P-101.VIB", 2.76)).toBe("WARNING");
    expect(tagSeverity("P-101.VIB", 7.1)).toBe("CRITICAL");
    expect(tagSeverity("C-101.TOP_TEMP", 110)).toBe("CRITICAL");
  });

  it("returns null for unknown tags or missing values", () => {
    expect(tagDeviation("X-1.FOO", 1)).toBeNull();
    expect(tagDeviation("P-101.VIB", undefined)).toBeNull();
  });
});

describe("equipmentVisualState", () => {
  it("is OFFLINE when no snapshot or stale snapshot", () => {
    expect(equipmentVisualState({ equipmentId: "P-101", values: null, snapshotTs: null, now: NOW }).severity).toBe("OFFLINE");
    const stale = equipmentVisualState({ equipmentId: "P-101", values: normalPump, snapshotTs: NOW - STALE_AFTER_MS - 1, now: NOW });
    expect(stale.severity).toBe("OFFLINE");
    expect(stale.color).toBe(SEVERITY_COLORS.OFFLINE);
  });

  it("is NORMAL with no emissive for healthy tags", () => {
    const state = equipmentVisualState({ equipmentId: "P-101", values: normalPump, snapshotTs: NOW, now: NOW });
    expect(state).toMatchObject({ severity: "NORMAL", emissiveIntensity: 0, blink: false });
  });

  it("escalates to the anomaly severity when the anomaly is newer than asset health", () => {
    const state = equipmentVisualState({
      equipmentId: "P-101",
      values: normalPump,
      snapshotTs: NOW,
      now: NOW,
      health: { score: 0.1, severity: "NORMAL", rulHours: null, updatedAt: new Date(NOW - 60_000).toISOString() },
      anomaly: anomaly("WARNING")
    });
    expect(state.severity).toBe("WARNING");
    expect(state.color).toBe(SEVERITY_COLORS.WARNING);
    expect(state.reasons).toContain("anomaly");
  });

  it("prefers newer asset health over an older anomaly", () => {
    const state = equipmentVisualState({
      equipmentId: "P-101",
      values: normalPump,
      snapshotTs: NOW,
      now: NOW,
      health: { score: 0.95, severity: "CRITICAL", rulHours: 4, updatedAt: new Date(NOW).toISOString() },
      anomaly: anomaly("NORMAL", NOW - 120_000)
    });
    expect(state.severity).toBe("CRITICAL");
    expect(state.reasons).toContain("health");
  });

  it("marks a tripped pump as CRITICAL and blinking", () => {
    const state = equipmentVisualState({ equipmentId: "P-101", values: { ...normalPump, "P-101.FLOW": 0, "P-101.VIB": 7.1 }, snapshotTs: NOW, now: NOW });
    expect(state).toMatchObject({ severity: "CRITICAL", blink: true });
    expect(state.reasons).toContain("trip");
  });

  it("uses tag deviations of the owning equipment only", () => {
    const values = { ...normalPump, "H-101.O2": 9 };
    expect(equipmentVisualState({ equipmentId: "P-101", values, snapshotTs: NOW, now: NOW }).severity).toBe("NORMAL");
    expect(equipmentVisualState({ equipmentId: "H-101", values, snapshotTs: NOW, now: NOW }).severity).toBe("CRITICAL");
  });
});

describe("detector and heater visuals", () => {
  it("pulses faster on SECOND than FIRST level", () => {
    expect(detectorVisualState("NORMAL").pulseHz).toBe(0);
    expect(detectorVisualState("FIRST").pulseHz).toBe(1);
    expect(detectorVisualState("SECOND").pulseHz).toBe(3);
    expect(pulseIntensity(0, 1.23)).toBe(0.35);
    const samples = [0, 0.1, 0.2, 0.3].map((t) => pulseIntensity(3, t));
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0.4);
  });

  it("maps fuel flow to flame intensity", () => {
    expect(flameIntensity(undefined)).toBe(0);
    expect(flameIntensity(0)).toBe(0);
    expect(flameIntensity(6)).toBe(0.15);
    expect(flameIntensity(9.65)).toBeCloseTo(0.6625, 3);
    expect(flameIntensity(20)).toBe(1);
    expect(flameIntensity(10.5)).toBeGreaterThan(flameIntensity(9));
  });

  it("builds a green→amber→red heat scale", () => {
    expect(heatColor(0, 10)).toBe("#3ecf8e");
    expect(heatColor(5, 10)).toBe("#f5a524");
    expect(heatColor(10, 10)).toBe("#e5484d");
    expect(heatOpacity(0, 10)).toBeLessThan(heatOpacity(10, 10));
  });
});
