import type { Permit, PermitAction } from "../domain/types";
import type { SessionUser } from "./auth";

export const ROLES = ["OPERATOR", "MAINTAINER", "SAFETY_MANAGER", "PERMIT_AUTHORITY", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const ACTION_ROLES: Record<PermitAction, readonly Role[] | null> = {
  APPROVE: ["PERMIT_AUTHORITY", "ADMIN"],
  REJECT: ["PERMIT_AUTHORITY", "ADMIN"],
  CONFIRM_RISK: ["SAFETY_MANAGER", "ADMIN"],
  GAS_TEST: null,
  LOTO: null,
  START: null,
  CLOSE: null,
  CANCEL: null
};

export const ACTION_ORDER: PermitAction[] = ["CONFIRM_RISK", "GAS_TEST", "LOTO", "APPROVE", "REJECT", "START", "CLOSE", "CANCEL"];

export function roleAllows(roles: readonly string[], action: PermitAction): boolean {
  const required = ACTION_ROLES[action];
  return required === null || roles.some((role) => (required as readonly string[]).includes(role));
}

export function canPerform(user: SessionUser | null, permit: Pick<Permit, "allowedActions">, action: PermitAction): boolean {
  return !!user && permit.allowedActions.includes(action) && roleAllows(user.roles, action);
}

export interface ActionAvailability {
  action: PermitAction;
  allowed: boolean;
  missingRoles: readonly Role[];
}

export function permitActions(user: SessionUser | null, permit: Pick<Permit, "allowedActions">): ActionAvailability[] {
  return ACTION_ORDER.filter((action) => permit.allowedActions.includes(action)).map((action) => ({
    action,
    allowed: canPerform(user, permit, action),
    missingRoles: user && roleAllows(user.roles, action) ? [] : ACTION_ROLES[action] ?? []
  }));
}
