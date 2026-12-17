import { ApiError, isNetworkError } from "../api/http";

export const GATE_ERROR_CODES = ["GAS_TEST_REQUIRED", "LOTO_REQUIRED", "SIMOPS_CONFLICT"] as const;
const KNOWN_CODES = new Set<string>([...GATE_ERROR_CODES, "INVALID_STATE", "FORBIDDEN", "HTTP_403", "VALIDATION", "NETWORK", "PERMIT_NOT_FOUND", "EQUIPMENT_NOT_FOUND"]);

export interface DescribedError {
  code: string;
  key: string;
  known: boolean;
  gate: boolean;
  conflicts: string[];
  fallback: string;
}

export function describeError(error: unknown): DescribedError {
  if (isNetworkError(error)) {
    return { code: "NETWORK", key: "errors.NETWORK", known: true, gate: false, conflicts: [], fallback: error.message };
  }
  if (error instanceof ApiError) {
    const known = KNOWN_CODES.has(error.code);
    const rawConflicts = (error.details.conflicts ?? error.details.simopsConflicts) as Array<{ permitNo?: string }> | undefined;
    const conflicts = Array.isArray(rawConflicts) ? rawConflicts.map((conflict) => conflict.permitNo ?? "?") : [];
    return {
      code: error.code,
      key: known ? `errors.${error.code}` : "errors.generic",
      known,
      gate: (GATE_ERROR_CODES as readonly string[]).includes(error.code),
      conflicts,
      fallback: error.message
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { code: "UNKNOWN", key: "errors.generic", known: false, gate: false, conflicts: [], fallback: message };
}

export function formatDateTime(value: string | undefined, language: string): string {
  if (!value) {
    return "—";
  }
  return new Intl.DateTimeFormat(language, { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
