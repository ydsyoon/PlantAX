import { permitActions } from "../auth/roles";
import { TERMINAL_STATUSES, type Permit } from "./types";

export type PermitFilter = "open" | "mine" | "all";

export function filterPermits(permits: Permit[], filter: PermitFilter, roles: readonly string[]): Permit[] {
  if (filter === "all") {
    return permits;
  }
  const open = permits.filter((permit) => !TERMINAL_STATUSES.includes(permit.status));
  if (filter === "open") {
    return open;
  }
  const user = { username: "", displayName: "", roles: [...roles] };
  return open.filter((permit) => permitActions(user, permit).some((availability) => availability.allowed && ["APPROVE", "CONFIRM_RISK"].includes(availability.action)));
}
