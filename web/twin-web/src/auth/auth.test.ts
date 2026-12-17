import { describe, expect, it } from "vitest";
import { hasAnyRole, rolesFromAccessToken } from "./auth";

function tokenWith(payload: Record<string, unknown>): string {
  const encode = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${encode({ alg: "none" })}.${encode(payload)}.`;
}

describe("rolesFromAccessToken", () => {
  it("keeps only PlantAX application roles", () => {
    const token = tokenWith({
      realm_access: { roles: ["OPERATOR", "offline_access", "default-roles-plantax", "uma_authorization", "ADMIN"] }
    });
    expect(rolesFromAccessToken(token)).toEqual(["OPERATOR", "ADMIN"]);
  });

  it("returns no roles for a malformed token", () => {
    expect(rolesFromAccessToken("not-a-jwt")).toEqual([]);
  });

  it("supports role checks on the filtered list", () => {
    const roles = rolesFromAccessToken(tokenWith({ realm_access: { roles: ["SAFETY_MANAGER", "offline_access"] } }));
    expect(hasAnyRole({ username: "sm1", displayName: "sm1", roles }, "SAFETY_MANAGER")).toBe(true);
    expect(hasAnyRole({ username: "sm1", displayName: "sm1", roles }, "OPERATOR")).toBe(false);
  });
});
