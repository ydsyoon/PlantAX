import { describe, expect, it } from "vitest";
import { consoleLinkFor, describeEnvelope, nextTourIndex, shouldAutoRotate, shouldShowStats, shouldStartTour, TOUR_STOPS } from "./uiLogic";

describe("display flags", () => {
  it("starts auto-rotation only when requested in the URL", () => {
    expect(shouldAutoRotate("")).toBe(false);
    expect(shouldAutoRotate("?autorotate")).toBe(true);
    expect(shouldAutoRotate("?autorotate=1")).toBe(true);
    expect(shouldAutoRotate("?autorotate=0")).toBe(false);
  });

  it("shows performance stats in development unless disabled", () => {
    expect(shouldShowStats(true, "")).toBe(true);
    expect(shouldShowStats(false, "")).toBe(false);
    expect(shouldShowStats(true, "?stats=0")).toBe(false);
  });
});

describe("describeEnvelope", () => {
  it("summarises soft-sensor estimates with their confidence interval", () => {
    const described = describeEnvelope({
      kind: "SOFTSENSOR",
      ts: 1,
      payload: { ts: 1, target: "NAPHTHA_T95", value: 168.28, ciLo: 167.27, ciHi: 169.27, modelVersion: "softsensor-t95@1" }
    });
    expect(described).toEqual({ target: "C-101", text: "NAPHTHA_T95 168.3 °C [167.3–169.3]", tone: "info" });
  });
});

describe("consoleLinkFor", () => {
  it("opens the console asset health page for the equipment", () => {
    expect(consoleLinkFor("http://localhost:3000/", "P-101B")).toBe("http://localhost:3000/assets?equipment=P-101B");
  });
});

describe("equipment tour", () => {
  it("starts from the overview, visits the main equipment and loops", () => {
    expect(TOUR_STOPS[0].targetId).toBeNull();
    expect(TOUR_STOPS.map((stop) => stop.targetId)).toEqual(expect.arrayContaining(["C-101", "H-101", "P-101"]));
    expect(nextTourIndex(0)).toBe(1);
    expect(nextTourIndex(TOUR_STOPS.length - 1)).toBe(0);
  });

  it("fits one full loop inside a 30 second clip", () => {
    const total = TOUR_STOPS.reduce((sum, stop) => sum + stop.dwellMs, 0);
    expect(total).toBeLessThanOrEqual(30_000);
  });

  it("starts only when requested in the URL", () => {
    expect(shouldStartTour("?tour=1")).toBe(true);
    expect(shouldStartTour("?tour=0")).toBe(false);
    expect(shouldStartTour("")).toBe(false);
  });
});
