import { describe, expect, it } from "vitest";
import { detectorLevelFromReadings, detectorReadingsFromTags, gasLevelFor, maxGasLevel } from "./gas";

describe("gas alarm levels (§6.3)", () => {
  it("classifies H2S at 10/15 ppm", () => {
    expect(gasLevelFor("H2S", 9.9)).toBe("NORMAL");
    expect(gasLevelFor("H2S", 10)).toBe("FIRST");
    expect(gasLevelFor("H2S", 15)).toBe("SECOND");
  });

  it("classifies LEL at 10/25 %", () => {
    expect(gasLevelFor("LEL", 11)).toBe("FIRST");
    expect(gasLevelFor("LEL", 25)).toBe("SECOND");
  });

  it("classifies O2 deficiency and enrichment", () => {
    expect(gasLevelFor("O2", 20.9)).toBe("NORMAL");
    expect(gasLevelFor("O2", 19.4)).toBe("FIRST");
    expect(gasLevelFor("O2", 23.6)).toBe("FIRST");
    expect(gasLevelFor("O2", 17.9)).toBe("SECOND");
  });

  it("takes the worst level across gases of a detector", () => {
    const values = { "GD-101.H2S": 12, "GD-101.LEL": 30, "GD-101.O2": 20.9, "GD-102.H2S": 99 };
    const readings = detectorReadingsFromTags("GD-101", values);
    expect(readings).toEqual({ H2S: 12, LEL: 30, O2: 20.9 });
    expect(detectorLevelFromReadings(readings)).toBe("SECOND");
    expect(maxGasLevel([])).toBe("NORMAL");
  });
});
