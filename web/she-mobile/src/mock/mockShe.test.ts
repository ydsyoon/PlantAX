import { describe, expect, it } from "vitest";
import type { TransportRequest } from "../api/http";
import { MockSheBackend } from "./mockShe";

const PA = ["PERMIT_AUTHORITY"];
const post = (path: string, body: unknown = {}): TransportRequest => ({ method: "POST", path, body, headers: {} });

describe("mock SHE backend state machine", () => {
  it("returns GAS_TEST_REQUIRED when the latest gas test failed", () => {
    const backend = new MockSheBackend();
    const response = backend.handle(post("/api/she/permits/PTW-2026-0003/approve"), PA, "pa1");
    expect(response).toMatchObject({ status: 409, body: { code: "GAS_TEST_REQUIRED" } });
  });

  it("walks gas test PASS → LOTO_REQUIRED → LOTO → APPROVED", () => {
    const backend = new MockSheBackend();
    const gas = backend.handle(post("/api/she/permits/PTW-2026-0003/gas-tests", { h2sPpm: 0.2, lelPct: 0.5, o2Pct: 20.9, measuredBy: "op1", detectorId: "PGD-07" }), ["OPERATOR"], "op1");
    expect(gas).toMatchObject({ status: 201, body: { result: "PASS" } });
    expect(backend.permits.find((permit) => permit.permitNo === "PTW-2026-0003")?.status).toBe("LOTO_PENDING");
    expect(backend.handle(post("/api/she/permits/PTW-2026-0003/approve"), PA, "pa1")).toMatchObject({ status: 409, body: { code: "LOTO_REQUIRED" } });
    const loto = backend.handle(post("/api/she/permits/PTW-2026-0003/loto", { points: [{ tag: "P-101-MV-01", isolationType: "VALVE", lockNo: "L-1" }], verifiedBy: "op1" }), ["OPERATOR"], "op1");
    expect(loto).toMatchObject({ status: 200, body: { status: "APPROVAL_PENDING" } });
    expect(backend.handle(post("/api/she/permits/PTW-2026-0003/approve"), PA, "pa1")).toMatchObject({ status: 200, body: { status: "APPROVED" } });
  });

  it("applies the HOT work LEL < 1% gate on the server side too", () => {
    const backend = new MockSheBackend();
    const gas = backend.handle(post("/api/she/permits/PTW-2026-0003/gas-tests", { h2sPpm: 0.2, lelPct: 1.5, o2Pct: 20.9, measuredBy: "op1", detectorId: "PGD-07" }), ["OPERATOR"], "op1");
    expect(gas).toMatchObject({ status: 201, body: { result: "FAIL", violations: ["LEL 1.5% ≥ 1%"] } });
  });

  it("returns SIMOPS_CONFLICT with conflicting permits", () => {
    const backend = new MockSheBackend();
    const response = backend.handle(post("/api/she/permits/PTW-2026-0006/approve"), PA, "pa1");
    expect(response).toMatchObject({ status: 409, body: { code: "SIMOPS_CONFLICT", details: { conflicts: [{ permitNo: "PTW-2026-0007" }] } } });
  });

  it("enforces gateway roles with 403", () => {
    const backend = new MockSheBackend();
    expect(backend.handle(post("/api/she/permits/PTW-2026-0006/approve"), ["OPERATOR"], "op1").status).toBe(403);
    expect(backend.handle(post("/api/she/permits/PTW-2026-0009/risk-assessment/confirm"), ["PERMIT_AUTHORITY"], "pa1").status).toBe(403);
    expect(backend.handle(post("/api/she/permits/PTW-2026-0009/risk-assessment/confirm"), ["SAFETY_MANAGER"], "sm1")).toMatchObject({ status: 200, body: { status: "GAS_TEST_PENDING" } });
  });

  it("creates permits with SIMOPS warnings and an async risk draft", async () => {
    const backend = new MockSheBackend({ riskDelayMs: 0 });
    const created = backend.handle(
      post("/api/she/permits", { equipmentId: "C-101", workType: "COLD", description: "x", plannedStart: new Date().toISOString(), plannedEnd: new Date(Date.now() + 3_600_000).toISOString() }),
      ["MAINTAINER"],
      "mt1"
    );
    expect(created).toMatchObject({ status: 201, body: { status: "REQUESTED", simopsConflicts: [{ permitNo: "PTW-2026-0007" }] } });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const permitNo = (created.body as { permitNo: string }).permitNo;
    expect(backend.permits.find((permit) => permit.permitNo === permitNo)).toMatchObject({ status: "RISK_ASSESSED", riskAssessment: { confirmed: false } });
  });
});
