import { useEffect, useState } from "react";
import { pumpDegradationShape } from "../domain/heaterModel";
import type { AnomalyEvent, GasAlarm, LiveEnvelope, PlantEvent, PpeViolation, SoftSensorEstimate } from "../domain/types";

export const CURVE_WIDTH = 220;
export const CURVE_HEIGHT = 70;
export const WARNING_PROGRESS = 0.375;

export function shouldShowStats(isDev: boolean, search: string): boolean {
  const flag = new URLSearchParams(search).get("stats");
  return flag === null ? isDev : flag !== "0";
}

export interface TourStop {
  targetId: string | null;
  dwellMs: number;
}

export const TOUR_STOPS: readonly TourStop[] = [
  { targetId: null, dwellMs: 4000 },
  { targetId: "C-101", dwellMs: 5500 },
  { targetId: "H-101", dwellMs: 5500 },
  { targetId: "P-101", dwellMs: 6500 },
  { targetId: "GD-101", dwellMs: 4500 }
];

export function nextTourIndex(index: number, stops: readonly TourStop[] = TOUR_STOPS): number {
  return (index + 1) % stops.length;
}

export function shouldStartTour(search: string): boolean {
  const flag = new URLSearchParams(search).get("tour");
  return flag !== null && flag !== "0";
}

export function shouldAutoRotate(search: string): boolean {
  const flag = new URLSearchParams(search).get("autorotate");
  return flag !== null && flag !== "0";
}

export function consoleLinkFor(consoleBase: string, equipmentId: string): string {
  return `${consoleBase.replace(/\/$/, "")}/assets?equipment=${encodeURIComponent(equipmentId)}`;
}

export function describeEnvelope(envelope: LiveEnvelope): { target: string; text: string; tone: "info" | "warn" | "bad" | "good" } {
  switch (envelope.kind) {
    case "ANOMALY": {
      const anomaly = envelope.payload as AnomalyEvent;
      const tone = anomaly.severity === "CRITICAL" ? "bad" : anomaly.severity === "WARNING" ? "warn" : "good";
      const rul = anomaly.rulHours === null || anomaly.rulHours === undefined ? "" : ` · RUL ${anomaly.rulHours.toFixed(1)}h`;
      return { target: anomaly.equipmentId, text: `${anomaly.severity} score ${anomaly.score.toFixed(2)}${rul}`, tone };
    }
    case "GAS_ALARM": {
      const alarm = envelope.payload as GasAlarm;
      const tone = alarm.state === "CLEARED" ? "good" : alarm.level === "SECOND" ? "bad" : "warn";
      return { target: alarm.detectorId, text: `${alarm.gas} ${alarm.value} ${alarm.unit} · ${alarm.level} ${alarm.state}`, tone };
    }
    case "PPE": {
      const violation = envelope.payload as PpeViolation;
      return { target: violation.cameraId, text: `${violation.violation} · ${violation.zone}`, tone: "warn" };
    }
    case "SOFTSENSOR": {
      const estimate = envelope.payload as SoftSensorEstimate;
      return {
        target: "C-101",
        text: `${estimate.target} ${estimate.value.toFixed(1)} °C [${estimate.ciLo.toFixed(1)}–${estimate.ciHi.toFixed(1)}]`,
        tone: "info"
      };
    }
    case "PLANT_EVENT": {
      const event = envelope.payload as PlantEvent;
      return { target: event.equipmentId ?? event.source, text: `${event.type} ${event.refId ?? ""} ${event.message}`.trim(), tone: "info" };
    }
    default:
      return { target: "", text: envelope.kind, tone: "info" };
  }
}

export function tagLatencyMs(snapshotTs: number | undefined, receivedAt: number | null): number | null {
  if (snapshotTs === undefined || receivedAt === null) {
    return null;
  }
  return Math.max(0, receivedAt - snapshotTs);
}

export function degradationCurvePath(samples = 40): string {
  const points: string[] = [];
  for (let index = 0; index <= samples; index += 1) {
    const d = index / samples;
    const x = d * CURVE_WIDTH;
    const y = CURVE_HEIGHT - pumpDegradationShape(d) * CURVE_HEIGHT;
    points.push(`${index === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return points.join(" ");
}

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
