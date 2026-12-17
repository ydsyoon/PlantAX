import type { Equipment, GasDetector, LiveEnvelope, PermitSummary, WorkOrder } from "../domain/types";

const isoMinutesAgo = (now: number, minutes: number) => new Date(now - minutes * 60_000).toISOString();

export function equipmentFixtures(now: number): Equipment[] {
  const health = (score: number) => ({ score, severity: "NORMAL" as const, rulHours: null, updatedAt: isoMinutesAgo(now, 5) });
  return [
    { id: "C-101", name: "상압증류탑", iso14224Class: "CL", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.08) },
    { id: "H-101", name: "상압 가열로", iso14224Class: "FH", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.12) },
    { id: "P-101", name: "원유 이송 펌프", iso14224Class: "PU", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.31) },
    { id: "P-101B", name: "원유 이송 펌프(예비)", iso14224Class: "PU", unit: "CDU-1", criticality: "B", status: "STANDBY", health: health(0.05) },
    { id: "GD-101", name: "가스감지기 P-101", iso14224Class: "FG", unit: "CDU-1", criticality: "A", status: "RUNNING", health: null },
    { id: "GD-102", name: "가스감지기 H-101", iso14224Class: "FG", unit: "CDU-1", criticality: "A", status: "RUNNING", health: null }
  ];
}

export function detectorFixtures(now: number): GasDetector[] {
  return [
    { id: "GD-101", location: "P-101 인근", x: 12.5, z: -3.0, readings: { H2S: 0.3, LEL: 0.2, O2: 20.9 }, level: "NORMAL", updatedAt: isoMinutesAgo(now, 0) },
    { id: "GD-102", location: "H-101 인근", x: -8.5, z: 4.5, readings: { H2S: 0.2, LEL: 0.1, O2: 20.9 }, level: "NORMAL", updatedAt: isoMinutesAgo(now, 0) }
  ];
}

export function workOrderFixtures(now: number): WorkOrder[] {
  return [
    { woNo: "WO-2026-0005", equipmentId: "P-101", title: "P-101 정기 윤활", status: "COMPLETED", priority: "P3", type: "PM", createdAt: isoMinutesAgo(now, 60 * 24 * 9) },
    { woNo: "WO-2026-0007", equipmentId: "P-101", title: "P-101 베어링 점검", description: "진동 추세 상승에 따른 점검", status: "APPROVED", priority: "P2", type: "PDM", createdAt: isoMinutesAgo(now, 60 * 20) },
    { woNo: "WO-2026-0008", equipmentId: "H-101", title: "H-101 버너 팁 청소", status: "REQUESTED", priority: "P3", type: "CM", createdAt: isoMinutesAgo(now, 60 * 6) },
    { woNo: "WO-2026-0009", equipmentId: "C-101", title: "C-101 탑정 압력계 교정", status: "PLANNED", priority: "P3", type: "PM", createdAt: isoMinutesAgo(now, 60 * 3) }
  ];
}

export function permitFixtures(now: number): PermitSummary[] {
  return [
    { permitNo: "PTW-2026-0002", equipmentId: "C-101", workType: "CONFINED", description: "C-101 맨홀 점검", status: "CLOSED", plannedStart: isoMinutesAgo(now, 60 * 48), plannedEnd: isoMinutesAgo(now, 60 * 40) },
    { permitNo: "PTW-2026-0003", equipmentId: "P-101", workType: "HOT", description: "P-101 흡입배관 용접 보수", status: "GAS_TEST_PENDING", plannedStart: isoMinutesAgo(now, -60), plannedEnd: isoMinutesAgo(now, -300) },
    { permitNo: "PTW-2026-0004", equipmentId: "H-101", workType: "COLD", description: "H-101 버너 팁 청소", status: "APPROVED", plannedStart: isoMinutesAgo(now, 30), plannedEnd: isoMinutesAgo(now, -120) }
  ];
}

export function eventHistoryFixtures(now: number): LiveEnvelope[] {
  return [
    {
      kind: "GAS_ALARM",
      ts: now - 45 * 60_000,
      payload: { alarmId: "hist-gas-1", ts: now - 45 * 60_000, detectorId: "GD-102", gas: "LEL", value: 11.2, unit: "%LEL", level: "FIRST", threshold: 10, state: "RAISED" }
    },
    {
      kind: "GAS_ALARM",
      ts: now - 38 * 60_000,
      payload: { alarmId: "hist-gas-2", ts: now - 38 * 60_000, detectorId: "GD-102", gas: "LEL", value: 3.1, unit: "%LEL", level: "NORMAL", threshold: 10, state: "CLEARED" }
    },
    {
      kind: "PPE",
      ts: now - 30 * 60_000,
      payload: { eventId: "hist-ppe-1", ts: now - 30 * 60_000, cameraId: "CAM-01", zone: "P-101 정비구역", violation: "NO_HELMET", confidence: 0.87 }
    },
    {
      kind: "PLANT_EVENT",
      ts: now - 20 * 60_000,
      payload: { eventId: "hist-evt-1", ts: now - 20 * 60_000, type: "GAS_TEST", source: "she-svc", equipmentId: "P-101", refId: "PTW-2026-0003", message: "가스측정 FAIL (H2S 12.0ppm)", payload: { result: "FAIL" } }
    }
  ];
}
