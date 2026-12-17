import type { TagMeta } from "./types";

const tag = (name: string, unit: string, equipment: string, description: string, lo: number, hi: number): TagMeta => ({
  name,
  unit,
  equipment,
  description,
  lo,
  hi
});

export const TAG_DICTIONARY: readonly TagMeta[] = [
  tag("C-101.FEED_FLOW", "t/h", "C-101", "원유 투입량", 440, 460),
  tag("C-101.TOP_TEMP", "°C", "C-101", "상압탑 탑정 온도", 118, 124),
  tag("C-101.TOP_PRESS", "kg/cm²g", "C-101", "탑정 압력", 1.1, 1.3),
  tag("C-101.REFLUX_FLOW", "t/h", "C-101", "환류량", 95, 110),
  tag("C-101.REFLUX_RATIO", "-", "C-101", "환류비", 1.3, 1.7),
  tag("C-101.TRAY10_TEMP", "°C", "C-101", "10단 온도", 175, 185),
  tag("C-101.TRAY20_TEMP", "°C", "C-101", "20단 온도", 245, 255),
  tag("C-101.BOTTOM_TEMP", "°C", "C-101", "탑저 온도", 340, 350),
  tag("C-101.NAPHTHA_DRAW_TEMP", "°C", "C-101", "나프타 인출 온도", 145, 155),
  tag("C-101.LPG_FLOW", "t/h", "C-101", "LPG 생산량", 10, 12.5),
  tag("C-101.NAPHTHA_FLOW", "t/h", "C-101", "나프타", 63, 72),
  tag("C-101.KERO_FLOW", "t/h", "C-101", "등유", 50, 58),
  tag("C-101.DIESEL_FLOW", "t/h", "C-101", "경유", 108, 118),
  tag("C-101.RESID_FLOW", "t/h", "C-101", "잔사유", 196, 210),
  tag("H-101.OUTLET_TEMP", "°C", "H-101", "가열로 출구 온도", 355, 365),
  tag("H-101.FUEL_FLOW", "t/h", "H-101", "연료 사용량", 9, 10.5),
  tag("H-101.O2", "%", "H-101", "배가스 O2", 1.5, 5),
  tag("H-101.FLUE_TEMP", "°C", "H-101", "배가스 온도", 170, 200),
  tag("H-101.CO", "ppm", "H-101", "배가스 CO", 0, 100),
  tag("H-101.EFFICIENCY", "%", "H-101", "열효율", 85, 92),
  tag("P-101.FLOW", "t/h", "P-101", "원유 이송량", 440, 460),
  tag("P-101.DISCH_PRESS", "kg/cm²g", "P-101", "토출 압력", 14, 16),
  tag("P-101.VIB", "mm/s", "P-101", "베어링 진동 RMS", 1.8, 2.3),
  tag("P-101.BRG_TEMP", "°C", "P-101", "베어링 온도", 63, 68),
  tag("P-101.CURRENT", "A", "P-101", "모터 전류", 118, 123),
  tag("GD-101.H2S", "ppm", "GD-101", "H2S", 0, 1),
  tag("GD-101.LEL", "%LEL", "GD-101", "가연성가스", 0, 1),
  tag("GD-101.O2", "%", "GD-101", "산소", 20.7, 21),
  tag("GD-102.H2S", "ppm", "GD-102", "H2S", 0, 1),
  tag("GD-102.LEL", "%LEL", "GD-102", "가연성가스", 0, 1),
  tag("GD-102.O2", "%", "GD-102", "산소", 20.7, 21)
];

export const TAG_META_BY_NAME: ReadonlyMap<string, TagMeta> = new Map(TAG_DICTIONARY.map((meta) => [meta.name, meta]));

export const EQUIPMENT_IDS = ["C-101", "H-101", "P-101", "P-101B"] as const;
export type PlantEquipmentId = (typeof EQUIPMENT_IDS)[number];

export const DETECTOR_IDS = ["GD-101", "GD-102"] as const;

export const OVERLAY_TAGS: Record<PlantEquipmentId, readonly string[]> = {
  "C-101": ["C-101.FEED_FLOW", "C-101.TOP_TEMP", "C-101.BOTTOM_TEMP", "C-101.TOP_PRESS"],
  "H-101": ["H-101.OUTLET_TEMP", "H-101.FUEL_FLOW", "H-101.O2", "H-101.EFFICIENCY"],
  "P-101": ["P-101.FLOW", "P-101.VIB", "P-101.BRG_TEMP", "P-101.CURRENT"],
  "P-101B": []
};

export const VIB_FAILURE_MM_S = 7.1;

export function tagsForEquipment(equipmentId: string): TagMeta[] {
  const telemetryOwner = equipmentId === "P-101B" ? "" : equipmentId;
  return TAG_DICTIONARY.filter((meta) => meta.equipment === telemetryOwner);
}

export function equipmentOfTag(tagName: string): string {
  const separator = tagName.indexOf(".");
  return separator < 0 ? tagName : tagName.slice(0, separator);
}

export function formatTagValue(value: number | undefined, unit: string): string {
  if (value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const magnitude = Math.abs(value);
  const digits = magnitude >= 100 ? 1 : magnitude >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${unit === "-" ? "" : unit}`.trim();
}
