import { describe, expect, it } from "vitest";
import { createI18n, initialLanguage } from "./index";
import { en } from "./en";
import { ko } from "./ko";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) {
    return [prefix];
  }
  return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
}

describe("i18n", () => {
  it("has identical key sets for ko and en", () => {
    expect(keys(en).sort()).toEqual(keys(ko).sort());
  });

  it("defaults to Korean and honours the stored language", () => {
    expect(initialLanguage(undefined)).toBe("ko");
    expect(initialLanguage({ getItem: () => "en" })).toBe("en");
    expect(createI18n("ko").t("errors.GAS_TEST_REQUIRED")).toContain("가스측정");
    expect(createI18n("en").t("newPermit.created", { permitNo: "PTW-2026-0010" })).toBe("PTW-2026-0010 requested");
  });
});
