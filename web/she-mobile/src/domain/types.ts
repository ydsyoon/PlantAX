export type WorkType = "HOT" | "COLD" | "CONFINED" | "ELECTRICAL";
export type PermitStatus =
  | "REQUESTED"
  | "RISK_ASSESSED"
  | "GAS_TEST_PENDING"
  | "LOTO_PENDING"
  | "APPROVAL_PENDING"
  | "APPROVED"
  | "IN_PROGRESS"
  | "CLOSED"
  | "REJECTED"
  | "CANCELLED";
export type PermitAction = "CONFIRM_RISK" | "GAS_TEST" | "LOTO" | "APPROVE" | "REJECT" | "START" | "CLOSE" | "CANCEL";
export type IsolationType = "VALVE" | "ELECTRICAL" | "BLIND";
export type GasTestResult = "PASS" | "FAIL";
export type Severity = "NORMAL" | "WARNING" | "CRITICAL";

export interface RiskAssessment {
  hazards: string[];
  controls: string[];
  requiredPpe: string[];
  sources: Array<{ docId: string; title: string; chunkId: string }>;
  model: string;
  generatedAt: string;
  confirmed: boolean;
}

export interface GasTest {
  id: string;
  h2sPpm: number;
  lelPct: number;
  o2Pct: number;
  result: GasTestResult;
  violations: string[];
  measuredBy: string;
  measuredAt: string;
  detectorId?: string;
}

export interface LotoPoint {
  tag: string;
  isolationType: IsolationType;
  lockNo: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface PermitRef {
  permitNo: string;
  status: PermitStatus;
  equipmentId: string;
}

export interface PermitHistory {
  from: PermitStatus | null;
  to: PermitStatus;
  by: string;
  at: string;
  comment?: string;
}

export interface Permit {
  permitNo: string;
  equipmentId: string;
  workType: WorkType;
  description: string;
  status: PermitStatus;
  requestedBy: string;
  plannedStart: string;
  plannedEnd: string;
  workOrderNo?: string | null;
  riskAssessment: RiskAssessment | null;
  gasTests: GasTest[];
  lotoPoints: LotoPoint[];
  simopsConflicts: PermitRef[];
  history: PermitHistory[];
  allowedActions: PermitAction[];
  processInstanceKey?: string | null;
}

export interface NewPermitRequest {
  equipmentId: string;
  workType: WorkType;
  description: string;
  plannedStart: string;
  plannedEnd: string;
  workOrderNo?: string;
}

export interface GasTestRequest {
  h2sPpm: number;
  lelPct: number;
  o2Pct: number;
  measuredBy: string;
  detectorId: string;
}

export interface GasTestResponse {
  id: string;
  result: GasTestResult;
  violations: string[];
  measuredAt: string;
}

export interface LotoRequest {
  points: Array<Pick<LotoPoint, "tag" | "isolationType" | "lockNo">>;
  verifiedBy: string;
}

export interface Equipment {
  id: string;
  name: string;
  iso14224Class: string;
  unit: string;
  criticality: string;
  status: string;
  health: { score: number; severity: Severity; rulHours: number | null; updatedAt: string } | null;
}

export interface WorkOrder {
  woNo: string;
  equipmentId: string;
  title: string;
  status: string;
  priority: string;
  type: string;
}

export const PERMIT_FLOW: PermitStatus[] = ["REQUESTED", "RISK_ASSESSED", "GAS_TEST_PENDING", "LOTO_PENDING", "APPROVAL_PENDING", "APPROVED", "IN_PROGRESS", "CLOSED"];
export const TERMINAL_STATUSES: PermitStatus[] = ["CLOSED", "REJECTED", "CANCELLED"];
