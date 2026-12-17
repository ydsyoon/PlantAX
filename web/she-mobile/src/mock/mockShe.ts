import { NetworkError, type Transport, type TransportRequest, type TransportResponse } from "../api/http";
import { evaluateGasGate, latestGasTestValid } from "../domain/gasGate";
import type {
  Equipment,
  GasTestRequest,
  LotoRequest,
  NewPermitRequest,
  Permit,
  PermitAction,
  PermitStatus,
  RiskAssessment,
  WorkOrder,
  WorkType
} from "../domain/types";

const ALLOWED_BY_STATUS: Record<PermitStatus, PermitAction[]> = {
  REQUESTED: ["CANCEL"],
  RISK_ASSESSED: ["CONFIRM_RISK", "REJECT", "CANCEL"],
  GAS_TEST_PENDING: ["GAS_TEST", "APPROVE", "REJECT", "CANCEL"],
  LOTO_PENDING: ["LOTO", "GAS_TEST", "APPROVE", "REJECT", "CANCEL"],
  APPROVAL_PENDING: ["APPROVE", "REJECT", "GAS_TEST", "CANCEL"],
  APPROVED: ["START", "CANCEL"],
  IN_PROGRESS: ["CLOSE"],
  CLOSED: [],
  REJECTED: [],
  CANCELLED: []
};

const APPROVABLE: PermitStatus[] = ["GAS_TEST_PENDING", "LOTO_PENDING", "APPROVAL_PENDING"];

const RISK_TEMPLATES: Record<WorkType, Pick<RiskAssessment, "hazards" | "controls" | "requiredPpe">> = {
  HOT: {
    hazards: ["가연성 증기 점화", "H2S 노출", "화상"],
    controls: ["작업 전·중 가스측정(LEL < 1%)", "화기감시자 배치", "인접 배수구 밀폐", "소화기 2대 비치"],
    requiredPpe: ["방염복", "안전모", "보안면", "H2S 개인감지기"]
  },
  COLD: {
    hazards: ["잔류 압력", "협착", "유류 비산"],
    controls: ["배관 감압·배액 확인", "LOTO 실시", "작업구역 통제"],
    requiredPpe: ["안전모", "보안경", "내화학 장갑"]
  },
  CONFINED: {
    hazards: ["산소결핍", "H2S 질식", "구조 지연"],
    controls: ["연속 환기", "출입 전 가스측정", "감시인 상주", "구조장비 비치"],
    requiredPpe: ["공기호흡기", "안전대", "H2S 개인감지기"]
  },
  ELECTRICAL: {
    hazards: ["감전", "아크 플래시"],
    controls: ["차단기 개방·잠금", "검전 확인", "접지"],
    requiredPpe: ["절연장갑", "아크 방호복", "안전모"]
  }
};

const iso = (ms: number) => new Date(ms).toISOString();

export interface MockSheOptions {
  now?: number;
  riskDelayMs?: number;
  latencyMs?: number;
}

export class MockSheBackend {
  permits: Permit[];
  equipment: Equipment[];
  workOrders: WorkOrder[];
  offline = false;
  sequence = 9;
  private gasSequence = 100;
  readonly riskDelayMs: number;
  readonly latencyMs: number;

  constructor(options: MockSheOptions = {}) {
    const now = options.now ?? Date.now();
    this.riskDelayMs = options.riskDelayMs ?? 1500;
    this.latencyMs = options.latencyMs ?? 150;
    this.equipment = equipmentFixtures(now);
    this.workOrders = workOrderFixtures();
    this.permits = permitFixtures(now);
  }

  private findPermit(permitNo: string): Permit | undefined {
    return this.permits.find((permit) => permit.permitNo === permitNo);
  }

  private save(permit: Permit): Permit {
    const withActions = { ...permit, allowedActions: ALLOWED_BY_STATUS[permit.status] };
    this.permits = this.permits.map((existing) => (existing.permitNo === permit.permitNo ? withActions : existing));
    return withActions;
  }

  private transition(permit: Permit, to: PermitStatus, by: string, comment?: string): Permit {
    return this.save({
      ...permit,
      status: to,
      history: [...permit.history, { from: permit.status, to, by, at: iso(Date.now()), comment }]
    });
  }

  private simopsConflicts(permit: Permit) {
    const start = Date.parse(permit.plannedStart);
    const end = Date.parse(permit.plannedEnd);
    return this.permits
      .filter((other) => other.permitNo !== permit.permitNo && other.equipmentId === permit.equipmentId)
      .filter((other) => other.status === "APPROVED" || other.status === "IN_PROGRESS")
      .filter((other) => Date.parse(other.plannedStart) < end && start < Date.parse(other.plannedEnd))
      .map((other) => ({ permitNo: other.permitNo, status: other.status, equipmentId: other.equipmentId }));
  }

  create(request: NewPermitRequest, by: string): Permit {
    this.sequence += 1;
    const now = Date.now();
    const permit: Permit = {
      permitNo: `PTW-2026-${String(this.sequence).padStart(4, "0")}`,
      ...request,
      status: "REQUESTED",
      requestedBy: by,
      workOrderNo: request.workOrderNo || null,
      riskAssessment: null,
      gasTests: [],
      lotoPoints: [],
      simopsConflicts: [],
      history: [{ from: null, to: "REQUESTED", by, at: iso(now) }],
      allowedActions: ALLOWED_BY_STATUS.REQUESTED,
      processInstanceKey: null
    };
    permit.simopsConflicts = [];
    this.permits = [permit, ...this.permits];
    const conflicts = this.simopsConflicts(permit);
    const saved = this.save({ ...permit, simopsConflicts: conflicts });
    setTimeout(() => this.generateRisk(saved.permitNo), this.riskDelayMs);
    return saved;
  }

  generateRisk(permitNo: string): void {
    const permit = this.findPermit(permitNo);
    if (!permit || permit.status !== "REQUESTED") {
      return;
    }
    const template = RISK_TEMPLATES[permit.workType];
    const withRisk = {
      ...permit,
      riskAssessment: {
        ...template,
        sources: [{ docId: "SOP-CDU-011", title: `${permit.workType} 작업 표준절차`, chunkId: "c-3" }],
        model: "qwen3:1.7b",
        generatedAt: iso(Date.now()),
        confirmed: false
      }
    };
    this.transition(withRisk, "RISK_ASSESSED", "ai-rag");
  }

  handle(request: TransportRequest, roles: readonly string[], user: string): TransportResponse {
    const url = new URL(request.path, "http://mock.local");
    const segments = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const ok = (body: unknown, status = 200): TransportResponse => ({ status, body });
    const fail = (status: number, code: string, message: string, details?: Record<string, unknown>): TransportResponse => ({
      status,
      body: { code, message, details }
    });
    const requireRole = (...allowed: string[]) => (roles.some((role) => allowed.includes(role)) ? null : fail(403, "FORBIDDEN", `requires ${allowed.join("|")}`));

    if (segments[0] !== "api") {
      return fail(404, "NOT_FOUND", url.pathname);
    }
    if (segments[1] === "asset") {
      if (segments[2] === "equipment" && segments[3]) {
        const item = this.equipment.find((equipment) => equipment.id === segments[3]);
        return item ? ok(item) : fail(404, "EQUIPMENT_NOT_FOUND", `${segments[3]} not found`);
      }
      if (segments[2] === "equipment") return ok(this.equipment);
      if (segments[2] === "work-orders") return ok(this.workOrders);
    }
    if (segments[1] !== "she" || segments[2] !== "permits") {
      return fail(404, "NOT_FOUND", url.pathname);
    }
    if (request.method === "GET" && segments.length === 3) {
      const status = url.searchParams.get("status");
      return ok(status ? this.permits.filter((permit) => permit.status === status) : this.permits);
    }
    if (request.method === "POST" && segments.length === 3) {
      const body = request.body as NewPermitRequest;
      if (!body?.equipmentId || !body.workType || !body.description) {
        return fail(422, "VALIDATION", "equipmentId, workType, description are required");
      }
      return ok(this.create(body, user), 201);
    }
    const permit = this.findPermit(segments[3]);
    if (!permit) {
      return fail(404, "PERMIT_NOT_FOUND", `${segments[3]} not found`);
    }
    if (request.method === "GET" && segments.length === 4) {
      return ok(permit);
    }
    const action = segments.slice(4).join("/");
    switch (action) {
      case "risk-assessment/confirm": {
        const denied = requireRole("SAFETY_MANAGER", "ADMIN");
        if (denied) return denied;
        if (permit.status !== "RISK_ASSESSED" || !permit.riskAssessment) return fail(409, "INVALID_STATE", `status ${permit.status}`);
        return ok(this.transition({ ...permit, riskAssessment: { ...permit.riskAssessment, confirmed: true } }, "GAS_TEST_PENDING", user));
      }
      case "risk-assessment/regenerate":
        return ok(permit);
      case "gas-tests": {
        if (!["GAS_TEST_PENDING", "LOTO_PENDING", "APPROVAL_PENDING"].includes(permit.status)) return fail(409, "INVALID_STATE", `status ${permit.status}`);
        const body = request.body as GasTestRequest;
        const gate = evaluateGasGate({ h2sPpm: body.h2sPpm, lelPct: body.lelPct, o2Pct: body.o2Pct }, permit.workType);
        if (!gate.complete) return fail(422, "VALIDATION", "h2sPpm, lelPct, o2Pct are required");
        this.gasSequence += 1;
        const test = {
          id: `GT-${this.gasSequence}`,
          ...body,
          result: gate.result ?? "FAIL",
          violations: gate.violations,
          measuredAt: iso(Date.now())
        };
        const updated = { ...permit, gasTests: [...permit.gasTests, test] };
        if (test.result === "PASS" && permit.status === "GAS_TEST_PENDING") {
          this.transition(updated, "LOTO_PENDING", user, "가스측정 PASS");
        } else {
          this.save(updated);
        }
        return ok({ id: test.id, result: test.result, violations: test.violations, measuredAt: test.measuredAt }, 201);
      }
      case "loto": {
        if (permit.status !== "LOTO_PENDING") return fail(409, "INVALID_STATE", `status ${permit.status}`);
        const body = request.body as LotoRequest;
        if (!body?.points?.length || body.points.some((point) => !point.tag || !point.lockNo)) return fail(422, "VALIDATION", "points[].tag and lockNo are required");
        const verifiedAt = iso(Date.now());
        const lotoPoints = [...permit.lotoPoints, ...body.points.map((point) => ({ ...point, verifiedBy: body.verifiedBy, verifiedAt }))];
        return ok(this.transition({ ...permit, lotoPoints }, "APPROVAL_PENDING", user, "LOTO 확인"));
      }
      case "approve": {
        const denied = requireRole("PERMIT_AUTHORITY", "ADMIN");
        if (denied) return denied;
        if (!APPROVABLE.includes(permit.status)) return fail(409, "INVALID_STATE", `status ${permit.status}`);
        if (!latestGasTestValid(permit.gasTests, Date.now())) {
          if (permit.status !== "GAS_TEST_PENDING") this.transition(permit, "GAS_TEST_PENDING", "system", "GAS_TEST_REQUIRED");
          return fail(409, "GAS_TEST_REQUIRED", "latest gas test must be PASS within 2 hours");
        }
        if (permit.lotoPoints.length === 0) return fail(409, "LOTO_REQUIRED", "LOTO points must be verified");
        const conflicts = this.simopsConflicts(permit);
        if (conflicts.length > 0) {
          this.save({ ...permit, simopsConflicts: conflicts });
          return fail(409, "SIMOPS_CONFLICT", "overlapping permit on same equipment", { conflicts });
        }
        return ok(this.transition(permit, "APPROVED", user));
      }
      case "reject": {
        const denied = requireRole("PERMIT_AUTHORITY", "ADMIN");
        if (denied) return denied;
        if (["CLOSED", "REJECTED", "CANCELLED"].includes(permit.status)) return fail(409, "INVALID_STATE", `status ${permit.status}`);
        return ok(this.transition(permit, "REJECTED", user, (request.body as { reason?: string })?.reason));
      }
      case "start":
        return permit.status === "APPROVED" ? ok(this.transition(permit, "IN_PROGRESS", user)) : fail(409, "INVALID_STATE", `status ${permit.status}`);
      case "close":
        return permit.status === "IN_PROGRESS" ? ok(this.transition(permit, "CLOSED", user)) : fail(409, "INVALID_STATE", `status ${permit.status}`);
      case "cancel":
        return ALLOWED_BY_STATUS[permit.status].includes("CANCEL") ? ok(this.transition(permit, "CANCELLED", user)) : fail(409, "INVALID_STATE", `status ${permit.status}`);
      default:
        return fail(404, "NOT_FOUND", url.pathname);
    }
  }

  transport(identity: () => { username: string; roles: readonly string[] }): Transport {
    return (request) =>
      new Promise((resolve, reject) => {
        setTimeout(() => {
          if (this.offline) {
            reject(new NetworkError("mock offline"));
            return;
          }
          const current = identity();
          resolve(this.handle(request, current.roles, current.username));
        }, this.latencyMs);
      });
  }
}

function equipmentFixtures(now: number): Equipment[] {
  const health = (score: number, severity: "NORMAL" | "WARNING", rulHours: number | null) => ({ score, severity, rulHours, updatedAt: iso(now - 120_000) });
  return [
    { id: "C-101", name: "상압증류탑", iso14224Class: "CL", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.08, "NORMAL", null) },
    { id: "H-101", name: "상압 가열로", iso14224Class: "FH", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.12, "NORMAL", null) },
    { id: "P-101", name: "원유 이송 펌프", iso14224Class: "PU", unit: "CDU-1", criticality: "A", status: "RUNNING", health: health(0.66, "WARNING", 27.5) },
    { id: "P-101B", name: "원유 이송 펌프(예비)", iso14224Class: "PU", unit: "CDU-1", criticality: "B", status: "STANDBY", health: health(0.05, "NORMAL", null) },
    { id: "GD-101", name: "가스감지기 P-101", iso14224Class: "FG", unit: "CDU-1", criticality: "A", status: "RUNNING", health: null },
    { id: "GD-102", name: "가스감지기 H-101", iso14224Class: "FG", unit: "CDU-1", criticality: "A", status: "RUNNING", health: null }
  ];
}

function workOrderFixtures(): WorkOrder[] {
  return [
    { woNo: "WO-2026-0007", equipmentId: "P-101", title: "P-101 베어링 점검", status: "APPROVED", priority: "P2", type: "PDM" },
    { woNo: "WO-2026-0008", equipmentId: "H-101", title: "H-101 버너 팁 청소", status: "REQUESTED", priority: "P3", type: "CM" },
    { woNo: "WO-2026-0009", equipmentId: "C-101", title: "C-101 탑정 압력계 교정", status: "PLANNED", priority: "P3", type: "PM" },
    { woNo: "WO-2026-0005", equipmentId: "P-101", title: "P-101 정기 윤활", status: "COMPLETED", priority: "P3", type: "PM" }
  ];
}

function permitFixtures(now: number): Permit[] {
  const hours = (value: number) => iso(now + value * 3_600_000);
  const ra = (workType: WorkType, confirmed: boolean): RiskAssessment => ({
    ...RISK_TEMPLATES[workType],
    sources: [{ docId: "SOP-CDU-011", title: `${workType} 작업 표준절차`, chunkId: "c-3" }],
    model: "qwen3:1.7b",
    generatedAt: hours(-3),
    confirmed
  });
  const base = (permitNo: string, equipmentId: string, workType: WorkType, description: string, status: PermitStatus): Permit => ({
    permitNo,
    equipmentId,
    workType,
    description,
    status,
    requestedBy: "mt1",
    plannedStart: hours(-1),
    plannedEnd: hours(4),
    workOrderNo: null,
    riskAssessment: ra(workType, status !== "RISK_ASSESSED"),
    gasTests: [],
    lotoPoints: [],
    simopsConflicts: [],
    history: [{ from: null, to: "REQUESTED", by: "mt1", at: hours(-4) }],
    allowedActions: ALLOWED_BY_STATUS[status],
    processInstanceKey: null
  });
  const passTest = (id: string, minutesAgo: number) => ({
    id,
    h2sPpm: 0.4,
    lelPct: 0.3,
    o2Pct: 20.9,
    result: "PASS" as const,
    violations: [],
    measuredBy: "op1",
    detectorId: "PGD-07",
    measuredAt: iso(now - minutesAgo * 60_000)
  });
  return [
    {
      ...base("PTW-2026-0003", "P-101", "HOT", "P-101 흡입배관 용접 보수", "GAS_TEST_PENDING"),
      workOrderNo: "WO-2026-0007",
      gasTests: [
        { id: "GT-090", h2sPpm: 12, lelPct: 0.8, o2Pct: 20.8, result: "FAIL", violations: ["H2S 12.0ppm ≥ 10ppm"], measuredBy: "op1", detectorId: "PGD-07", measuredAt: iso(now - 25 * 60_000) }
      ]
    },
    { ...base("PTW-2026-0009", "P-101B", "COLD", "P-101B 스트레이너 청소", "RISK_ASSESSED") },
    {
      ...base("PTW-2026-0008", "H-101", "ELECTRICAL", "H-101 송풍기 모터 단자 점검", "LOTO_PENDING"),
      gasTests: [passTest("GT-091", 20)]
    },
    {
      ...base("PTW-2026-0006", "C-101", "CONFINED", "C-101 탑저 스트레이너 점검", "APPROVAL_PENDING"),
      gasTests: [passTest("GT-092", 15)],
      lotoPoints: [{ tag: "C-101-MV-03", isolationType: "BLIND", lockNo: "L-221", verifiedBy: "op1", verifiedAt: iso(now - 10 * 60_000) }]
    },
    { ...base("PTW-2026-0007", "C-101", "COLD", "C-101 계측 노즐 교체", "IN_PROGRESS"), gasTests: [passTest("GT-089", 90)] },
    { ...base("PTW-2026-0004", "H-101", "COLD", "H-101 버너 팁 청소", "APPROVED"), plannedStart: hours(6), plannedEnd: hours(9) },
    { ...base("PTW-2026-0002", "C-101", "CONFINED", "C-101 맨홀 점검", "CLOSED"), plannedStart: hours(-48), plannedEnd: hours(-40) }
  ];
}
