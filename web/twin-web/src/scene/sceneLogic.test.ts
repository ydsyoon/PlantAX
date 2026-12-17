import { describe, expect, it } from "vitest";
import { easeInOutCubic, focusPose, interpolatePose, isNewViewCommand } from "./sceneLogic";

describe("isNewViewCommand", () => {
  it("applies a command once per nonce", () => {
    const command = { kind: "focus" as const, targetId: "P-101", nonce: 3 };
    expect(isNewViewCommand(command, null)).toBe(true);
    expect(isNewViewCommand(command, 3)).toBe(false);
    expect(isNewViewCommand({ ...command, nonce: 4 }, 3)).toBe(true);
  });

  it("ignores an empty command", () => {
    expect(isNewViewCommand(null, null)).toBe(false);
  });
});

describe("camera transition", () => {
  const from = { camera: [0, 0, 0] as [number, number, number], target: [10, 10, 10] as [number, number, number] };
  const to = { camera: [10, 20, 30] as [number, number, number], target: [0, 0, 0] as [number, number, number] };

  it("eases from start to end with a symmetric midpoint", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
  });

  it("interpolates camera and target together and lands exactly on the destination", () => {
    expect(interpolatePose(from, to, 0)).toEqual(from);
    expect(interpolatePose(from, to, 1)).toEqual(to);
    const mid = interpolatePose(from, to, 0.5);
    expect(mid.camera[1]).toBeCloseTo(10);
    expect(mid.target[0]).toBeCloseTo(5);
  });
});

describe("focusPose", () => {
  it("looks down on gas detectors from a higher angle", () => {
    const detector = focusPose("GD-102", [0, 2, 0]);
    const pump = focusPose("P-101", [0, 2, 0]);
    expect(detector.camera[1] - detector.target[1]).toBeGreaterThan(pump.camera[1] - pump.target[1]);
    expect(detector.target).toEqual([0, 2, 0]);
  });
});
