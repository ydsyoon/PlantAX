import type { IsolationType } from "../domain/types";

export const EQUIPMENT_CHOICES = ["C-101", "H-101", "P-101", "P-101B", "GD-101", "GD-102"] as const;
export const DETECTOR_CHOICES = ["PGD-07", "PGD-08", "GD-101", "GD-102"] as const;
export const ISOLATION_TYPES: IsolationType[] = ["VALVE", "ELECTRICAL", "BLIND"];

export function toLocalInput(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const EQUIPMENT_ID_PATTERN = /\b([A-Z]{1,3}-\d{3}[A-Z]?)\b/;

export function parseEquipmentId(raw: string): string | null {
  const match = EQUIPMENT_ID_PATTERN.exec(raw.trim().toUpperCase());
  return match ? match[1] : null;
}

export interface LotoDraftPoint {
  key: number;
  tag: string;
  isolationType: IsolationType;
  lockNo: string;
}

export function lotoDraftValid(points: LotoDraftPoint[], verifiedBy: string): boolean {
  return points.length > 0 && verifiedBy.trim() !== "" && points.every((point) => point.tag.trim() !== "" && point.lockNo.trim() !== "");
}
