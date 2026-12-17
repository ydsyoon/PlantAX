import { detectorLevelFromReadings, detectorReadingsFromTags, maxGasLevel } from "../domain/gas";
import type { GasDetector, GasLevel } from "../domain/types";
import { PLANT_LAYOUT, type Vec3 } from "./plantGeometry";

export const HOME_CAMERA: Vec3 = [40, 34, 58];

export const HOME_TARGET: Vec3 = [-4, 11, 0];

export interface ViewCommand {
  kind: "reset" | "focus";
  targetId?: string;
  nonce: number;
}

export const CAMERA_TRANSITION_MS = 1600;

export interface CameraPose {
  camera: Vec3;
  target: Vec3;
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped ** 3 : 1 - (-2 * clamped + 2) ** 3 / 2;
}

export function interpolatePose(from: CameraPose, to: CameraPose, progress: number): CameraPose {
  const k = easeInOutCubic(progress);
  const mix = (a: Vec3, b: Vec3): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  return { camera: mix(from.camera, to.camera), target: mix(from.target, to.target) };
}

export function isNewViewCommand(command: ViewCommand | null, lastAppliedNonce: number | null): command is ViewCommand {
  return command !== null && command.nonce !== lastAppliedNonce;
}

export function focusPose(targetId: string, focus: Vec3): { camera: Vec3; target: Vec3 } {
  const isTall = targetId === "C-101" || targetId === "H-101";
  const isDetector = targetId.startsWith("GD-");
  const distance = isTall ? 26 : 9;
  const elevation = isDetector ? 1 : 0.55;
  return {
    camera: [focus[0] + distance, focus[1] + distance * elevation, focus[2] + distance],
    target: focus
  };
}

export const DETECTOR_HEAD_Y = 2.3;

export function liveDetectorLevel(detector: GasDetector, values: Record<string, number> | undefined, alarmLevels: GasLevel[]): GasLevel {
  const fromTags = values ? detectorLevelFromReadings(detectorReadingsFromTags(detector.id, values)) : detector.level;
  return maxGasLevel([fromTags, ...alarmLevels]);
}

interface Zone {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export function heatmapZones(detectors: GasDetector[] | undefined): Zone[] {
  const equipmentZones = Object.entries(PLANT_LAYOUT).map(([id, layout]) => ({
    id,
    x: layout.position[0],
    z: layout.position[2],
    radius: layout.footprintRadius
  }));
  const detectorZones = (detectors ?? []).map((detector) => ({ id: detector.id, x: detector.x, z: detector.z, radius: 1.6 }));
  return [...equipmentZones, ...detectorZones];
}
