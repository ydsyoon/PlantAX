import { describe, expect, it } from "vitest";
import { canPerform, permitActions, roleAllows } from "./roles";
import type { SessionUser } from "./auth";
import { filterPermits } from "../domain/permitFilter";
import type { Permit, PermitAction } from "../domain/types";

const user = (...roles: string[]): SessionUser => ({ username: "u", displayName: "u", roles });
const permit = (allowedActions: PermitAction[], status: Permit["status"] = "APPROVAL_PENDING") => ({ allowedActions, status }) as Permit;

describe("role gating (§9)", () => {
  it("restricts approve/reject to PERMIT_AUTHORITY and ADMIN", () => {
    expect(roleAllows(["PERMIT_AUTHORITY"], "APPROVE")).toBe(true);
    expect(roleAllows(["ADMIN"], "REJECT")).toBe(true);
    expect(roleAllows(["SAFETY_MANAGER"], "APPROVE")).toBe(false);
    expect(roleAllows(["OPERATOR"], "REJECT")).toBe(false);
  });

  it("restricts risk confirmation to SAFETY_MANAGER and ADMIN", () => {
    expect(roleAllows(["SAFETY_MANAGER"], "CONFIRM_RISK")).toBe(true);
    expect(roleAllows(["PERMIT_AUTHORITY"], "CONFIRM_RISK")).toBe(false);
  });

  it("lets any authenticated user do field actions", () => {
    expect(roleAllows(["OPERATOR"], "GAS_TEST")).toBe(true);
    expect(roleAllows(["MAINTAINER"], "LOTO")).toBe(true);
    expect(canPerform(null, permit(["GAS_TEST"]), "GAS_TEST")).toBe(false);
  });

  it("intersects server allowedActions with roles and reports missing roles", () => {
    const actions = permitActions(user("OPERATOR"), permit(["APPROVE", "GAS_TEST", "CANCEL"]));
    expect(actions.map((availability) => [availability.action, availability.allowed])).toEqual([
      ["GAS_TEST", true],
      ["APPROVE", false],
      ["CANCEL", true]
    ]);
    expect(actions[1].missingRoles).toEqual(["PERMIT_AUTHORITY", "ADMIN"]);
    expect(canPerform(user("PERMIT_AUTHORITY"), permit(["GAS_TEST"]), "APPROVE")).toBe(false);
  });

  it("filters 'my approvals' by what the role can decide", () => {
    const permits = [
      { ...permit(["APPROVE", "REJECT"]), permitNo: "A" },
      { ...permit(["CONFIRM_RISK"], "RISK_ASSESSED"), permitNo: "B" },
      { ...permit([], "CLOSED"), permitNo: "C" }
    ] as Permit[];
    expect(filterPermits(permits, "mine", ["PERMIT_AUTHORITY"]).map((item) => item.permitNo)).toEqual(["A"]);
    expect(filterPermits(permits, "mine", ["SAFETY_MANAGER"]).map((item) => item.permitNo)).toEqual(["B"]);
    expect(filterPermits(permits, "open", []).map((item) => item.permitNo)).toEqual(["A", "B"]);
    expect(filterPermits(permits, "all", [])).toHaveLength(3);
  });
});
