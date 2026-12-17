import type { SessionUser } from "../auth/auth";

export interface IdentityStore {
  get(): SessionUser;
  set(user: SessionUser): void;
  subscribe(listener: () => void): () => void;
}

export function createIdentityStore(initial: SessionUser): IdentityStore {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set(user) {
      current = user;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}

export const MOCK_USERS: Record<string, SessionUser> = {
  OPERATOR: { username: "op1", displayName: "op1", roles: ["OPERATOR"] },
  MAINTAINER: { username: "mt1", displayName: "mt1", roles: ["MAINTAINER"] },
  SAFETY_MANAGER: { username: "sm1", displayName: "sm1", roles: ["SAFETY_MANAGER"] },
  PERMIT_AUTHORITY: { username: "pa1", displayName: "pa1", roles: ["PERMIT_AUTHORITY"] },
  ADMIN: { username: "admin1", displayName: "admin1", roles: ["OPERATOR", "MAINTAINER", "SAFETY_MANAGER", "PERMIT_AUTHORITY", "ADMIN"] }
};
