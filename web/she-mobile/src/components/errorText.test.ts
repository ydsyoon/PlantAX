import { describe, expect, it } from "vitest";
import { ApiError, NetworkError } from "../api/http";
import { describeError } from "./errorText";

describe("describeError", () => {
  it("maps 409 gate codes to dedicated messages", () => {
    for (const code of ["GAS_TEST_REQUIRED", "LOTO_REQUIRED", "SIMOPS_CONFLICT"]) {
      expect(describeError(new ApiError(409, { code }))).toMatchObject({ key: `errors.${code}`, gate: true, known: true });
    }
    expect(describeError(new ApiError(409, { code: "SIMOPS_CONFLICT", details: { conflicts: [{ permitNo: "PTW-7" }] } })).conflicts).toEqual(["PTW-7"]);
  });

  it("handles network and unknown errors", () => {
    expect(describeError(new NetworkError())).toMatchObject({ code: "NETWORK", key: "errors.NETWORK" });
    expect(describeError(new ApiError(500, { code: "BOOM", message: "x" }))).toMatchObject({ key: "errors.generic", known: false });
    expect(describeError(new Error("oops")).code).toBe("UNKNOWN");
  });
});
