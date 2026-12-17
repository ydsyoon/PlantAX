import { describe, expect, it } from "vitest";
import type { AnomalyEvent, GasAlarm } from "../domain/types";
import { createMockTransport } from "./mockBackend";
import { MockPlant } from "./mockPlant";

function run(plant: MockPlant, seconds: number, start: number) {
  const events = [];
  for (let second = 1; second <= seconds; second += 1) {
    events.push(...plant.tick(start + second * 1000));
  }
  return events;
}

describe("MockPlant", () => {
  it("is deterministic for a given seed", () => {
    const a = new MockPlant({ seed: 7, now: 0 }).snapshot().values;
    const b = new MockPlant({ seed: 7, now: 0 }).snapshot().values;
    expect(a).toEqual(b);
  });

  it("raises a P-101 WARNING anomaly near d=0.375 and drafts a PDM work order", () => {
    const plant = new MockPlant({ now: 0, initialPumpProgress: 0.36, scheduledLeaks: false, timeScale: 3600 });
    plant.workOrders = plant.workOrders.filter((wo) => wo.type !== "PDM");
    const events = run(plant, 3, 0);
    const anomalies = events.filter((event) => event.kind === "ANOMALY").map((event) => event.payload as AnomalyEvent);
    expect(anomalies.some((anomaly) => anomaly.severity === "WARNING")).toBe(true);
    expect(events.some((event) => event.kind === "PLANT_EVENT")).toBe(true);
    expect(plant.workOrders[0]).toMatchObject({ type: "PDM", status: "DRAFT", equipmentId: "P-101" });
  });

  it("follows the O2 setpoint with a first-order lag", () => {
    const plant = new MockPlant({ now: 0, scheduledLeaks: false, timeScale: 60 });
    plant.setSetpoints({ "H-101.O2_SP": 2.0 });
    run(plant, 600, 0);
    expect(plant.o2Actual).toBeLessThan(2.05);
    expect(plant.snapshot().values["H-101.EFFICIENCY"]).toBeGreaterThan(91);
  });

  it("emits gas alarms for a leak and clears them afterwards", () => {
    const plant = new MockPlant({ now: 0, scheduledLeaks: false, timeScale: 60 });
    plant.triggerLeak("GD-101", "H2S", 18, 30);
    const events = run(plant, 40, 0).filter((event) => event.kind === "GAS_ALARM").map((event) => event.payload as GasAlarm);
    expect(events.map((alarm) => alarm.state)).toEqual(expect.arrayContaining(["RAISED", "ESCALATED", "CLEARED"]));
  });
});

describe("mock transport", () => {
  it("serves REST fixtures and 404 for unknown routes", async () => {
    const plant = new MockPlant({ now: 0, scheduledLeaks: false });
    const transport = createMockTransport(plant, 0);
    const detectors = await transport({ method: "GET", path: "/api/she/gas/detectors", headers: {} });
    expect((detectors.body as Array<{ id: string }>).map((detector) => detector.id)).toEqual(["GD-101", "GD-102"]);
    const optimize = await transport({ method: "POST", path: "/api/ai/energy/optimize", body: { o2: 2, feedTph: 450 }, headers: {} });
    expect(optimize.status).toBe(200);
    const missing = await transport({ method: "GET", path: "/api/nope", headers: {} });
    expect(missing.status).toBe(404);
  });
});
