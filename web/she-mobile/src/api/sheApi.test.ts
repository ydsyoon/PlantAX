import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiClient, fetchTransport, NetworkError, type Transport } from "./http";
import { createSheApi, gasTestPath, lotoPath } from "./sheApi";

function recording(status: number, body: unknown) {
  const calls: Parameters<Transport>[0][] = [];
  const transport: Transport = async (request) => {
    calls.push(request);
    return { status, body };
  };
  return { transport, calls };
}

describe("SHE API client", () => {
  it("builds permit endpoints and attaches the bearer token", async () => {
    const { transport, calls } = recording(201, { id: "GT-1", result: "PASS", violations: [], measuredAt: "x" });
    const api = createSheApi(createApiClient(transport, async () => "jwt"));
    await api.submitGasTest("PTW-2026-0003", { h2sPpm: 0.1, lelPct: 0.2, o2Pct: 20.9, measuredBy: "op1", detectorId: "PGD-07" });
    await api.submitLoto("PTW-2026-0003", { points: [{ tag: "P-101-MV-01", isolationType: "VALVE", lockNo: "L-1" }], verifiedBy: "op1" });
    await api.reject("PTW-2026-0003", "가스 재측정 필요");
    await api.permits("APPROVAL_PENDING");
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/she/permits/PTW-2026-0003/gas-tests",
      "POST /api/she/permits/PTW-2026-0003/loto",
      "POST /api/she/permits/PTW-2026-0003/reject",
      "GET /api/she/permits?status=APPROVAL_PENDING"
    ]);
    expect(calls[2].body).toEqual({ reason: "가스 재측정 필요" });
    expect(calls.every((call) => call.headers.Authorization === "Bearer jwt")).toBe(true);
    expect(gasTestPath("A B")).toBe("/api/she/permits/A%20B/gas-tests");
    expect(lotoPath("PTW-1")).toBe("/api/she/permits/PTW-1/loto");
  });

  it("surfaces 409 gate codes as ApiError with details", async () => {
    const { transport } = recording(409, { code: "SIMOPS_CONFLICT", message: "overlap", details: { conflicts: [{ permitNo: "PTW-2026-0007" }] } });
    const api = createSheApi(createApiClient(transport, async () => null));
    const error = await api.approve("PTW-2026-0006").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "SIMOPS_CONFLICT", details: { conflicts: [{ permitNo: "PTW-2026-0007" }] } });
  });

  it("turns fetch failures into NetworkError", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const api = createSheApi(createApiClient(fetchTransport("", fetchImpl as unknown as typeof fetch), async () => null));
    await expect(api.permits()).rejects.toBeInstanceOf(NetworkError);
  });
});
