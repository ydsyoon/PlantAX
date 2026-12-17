import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, fetchTransport, type Transport } from "./http";
import { buildWhatIfRequest, clampO2, createTwinApi, openPermitsFor, openWorkOrdersFor } from "./twinApi";
import type { EnergyResult } from "../domain/types";
import { evaluateWhatIf } from "../domain/heaterModel";

function recordingTransport(response: { status: number; body: unknown }) {
  const calls: Parameters<Transport>[0][] = [];
  const transport: Transport = async (request) => {
    calls.push(request);
    return response;
  };
  return { transport, calls };
}

describe("what-if API client", () => {
  it("posts the what-if request with live context and bearer token", async () => {
    const result: EnergyResult = evaluateWhatIf(4, 2.5, 450);
    const { transport, calls } = recordingTransport({ status: 200, body: result });
    const api = createTwinApi(createApiClient(transport, async () => "token-123"));
    const response = await api.optimizeEnergy(buildWhatIfRequest(2.54, { "H-101.FUEL_FLOW": 9.7, "H-101.FLUE_TEMP": 187, "C-101.FEED_FLOW": 451 }));
    expect(response.recommended.o2).toBe(2.5);
    expect(calls[0]).toMatchObject({
      method: "POST",
      path: "/api/ai/energy/optimize",
      body: { o2: 2.5, fuelTph: 9.7, flueTemp: 187, feedTph: 451 },
      headers: { Authorization: "Bearer token-123" }
    });
  });

  it("falls back to reference operating values when tags are missing", () => {
    expect(buildWhatIfRequest(9, null)).toEqual({ o2: 5, fuelTph: 9.65, flueTemp: 187, feedTph: 450 });
    expect(clampO2(1.0)).toBe(1.5);
    expect(clampO2(2.04)).toBe(2);
  });

  it("applies the O2 setpoint through /api/sim/setpoints", async () => {
    const { transport, calls } = recordingTransport({ status: 200, body: {} });
    const api = createTwinApi(createApiClient(transport, async () => null));
    await api.applyO2Setpoint(2.06);
    expect(calls[0]).toMatchObject({ method: "POST", path: "/api/sim/setpoints", body: { "H-101.O2_SP": 2.1 } });
    expect(calls[0].headers.Authorization).toBeUndefined();
  });

  it("maps error bodies to ApiError", async () => {
    const { transport } = recordingTransport({ status: 403, body: { code: "FORBIDDEN", message: "role required" } });
    const api = createTwinApi(createApiClient(transport, async () => "t"));
    const error = await api.applyO2Setpoint(2).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN", message: "role required" });
  });
});

describe("fetchTransport", () => {
  it("serializes JSON bodies and tolerates non-JSON responses", async () => {
    const fetchImpl = vi.fn(async () => new Response("upstream down", { status: 502 }));
    const transport = fetchTransport("http://gw:8080", fetchImpl as unknown as typeof fetch);
    const response = await transport({ method: "POST", path: "/api/x", body: { a: 1 }, headers: { Accept: "application/json" } });
    expect(response).toEqual({ status: 502, body: { message: "upstream down" } });
    expect(fetchImpl).toHaveBeenCalledWith("http://gw:8080/api/x", expect.objectContaining({ method: "POST", body: "{\"a\":1}" }));
  });
});

describe("open work filters", () => {
  it("keeps only open WOs and PTWs of the selected equipment", () => {
    const wos = [
      { woNo: "1", equipmentId: "P-101", title: "", status: "COMPLETED", priority: "P3" as const, type: "PM" as const },
      { woNo: "2", equipmentId: "P-101", title: "", status: "APPROVED", priority: "P2" as const, type: "PDM" as const },
      { woNo: "3", equipmentId: "H-101", title: "", status: "DRAFT", priority: "P2" as const, type: "CM" as const }
    ];
    expect(openWorkOrdersFor("P-101", wos).map((wo) => wo.woNo)).toEqual(["2"]);
    const permits = [
      { permitNo: "a", equipmentId: "P-101", workType: "HOT" as const, description: "", status: "CLOSED" },
      { permitNo: "b", equipmentId: "P-101", workType: "HOT" as const, description: "", status: "GAS_TEST_PENDING" }
    ];
    expect(openPermitsFor("P-101", permits).map((permit) => permit.permitNo)).toEqual(["b"]);
  });
});
