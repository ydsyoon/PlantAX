import { detectorLevelFromReadings, detectorReadingsFromTags } from "../domain/gas";
import { evaluateWhatIf } from "../domain/heaterModel";
import { TAG_DICTIONARY } from "../domain/tags";
import type { EnergyWhatIfRequest, GasDetector } from "../domain/types";
import type { Transport, TransportRequest, TransportResponse } from "../api/http";
import { detectorFixtures } from "./fixtures";
import type { MockPlant } from "./mockPlant";

const ok = (body: unknown): TransportResponse => ({ status: 200, body });
const notFound = (path: string): TransportResponse => ({ status: 404, body: { code: "NOT_FOUND", message: `mock: ${path}` } });

function detectorsFrom(plant: MockPlant): GasDetector[] {
  const values = plant.snapshot().values;
  return detectorFixtures(plant.lastTs).map((detector) => {
    const readings = detectorReadingsFromTags(detector.id, values);
    return { ...detector, readings, level: detectorLevelFromReadings(readings), updatedAt: new Date(plant.lastTs).toISOString() };
  });
}

export function createMockTransport(plant: MockPlant, latencyMs = 120): Transport {
  const route = (request: TransportRequest): TransportResponse => {
    const url = new URL(request.path, "http://mock.local");
    const path = url.pathname;
    if (request.method === "GET") {
      if (path === "/api/historian/tags") return ok(TAG_DICTIONARY);
      if (path === "/api/historian/tags/latest") return ok(plant.snapshot());
      if (path === "/api/historian/events") return ok(plant.events.slice(0, Number(url.searchParams.get("limit") ?? 100)));
      if (path === "/api/asset/equipment") return ok(plant.equipment);
      if (path.startsWith("/api/asset/equipment/")) {
        const id = decodeURIComponent(path.split("/")[4] ?? "");
        const item = plant.equipment.find((equipment) => equipment.id === id);
        return item ? ok(item) : notFound(path);
      }
      if (path === "/api/asset/work-orders") return ok(plant.workOrders);
      if (path === "/api/she/permits") return ok(plant.permits);
      if (path === "/api/she/gas/detectors") return ok(detectorsFrom(plant));
      if (path === "/api/sim/state") return ok(plant.state());
      if (path === "/api/ai/energy/recommendation") {
        const values = plant.snapshot().values;
        return ok(evaluateWhatIf(values["H-101.O2"], 2.0, values["C-101.FEED_FLOW"]));
      }
    }
    if (request.method === "POST") {
      if (path === "/api/ai/energy/optimize") {
        const body = request.body as EnergyWhatIfRequest;
        const values = plant.snapshot().values;
        return ok(evaluateWhatIf(values["H-101.O2"], body.o2, body.feedTph ?? values["C-101.FEED_FLOW"]));
      }
      if (path === "/api/sim/setpoints") return ok(plant.setSetpoints(request.body as Record<string, number>));
      if (path === "/api/sim/scenarios/pump-repair") {
        plant.repairPump();
        return ok(plant.state());
      }
    }
    return notFound(path);
  };
  return (request) =>
    new Promise((resolve) => {
      setTimeout(() => resolve(route(request)), latencyMs);
    });
}
