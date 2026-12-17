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
    expect(createI18n("ko").t("toolbar.resetView")).toBe("시점 초기화");
    expect(createI18n("en").t("whatIf.applied", { value: "2.0" })).toBe("H-101.O2_SP = 2.0% applied");
  });
});
