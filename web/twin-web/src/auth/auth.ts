import { UserManager, WebStorageStateStore, type User } from "oidc-client-ts";
import type { PlantaxConfig } from "../config/runtimeConfig";

export interface SessionUser {
  username: string;
  displayName: string;
  roles: string[];
}

export interface AuthSession {
  user: SessionUser;
  getAccessToken(): Promise<string | null>;
  logout(): Promise<void>;
}

export function decodeJwtPayload(token: string): Record<string, unknown> {
  const segment = token.split(".")[1];
  if (!segment) {
    return {};
  }
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
  try {
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export const APP_ROLES = ["OPERATOR", "MAINTAINER", "SAFETY_MANAGER", "PERMIT_AUTHORITY", "ADMIN"] as const;

export function rolesFromAccessToken(token: string): string[] {
  const payload = decodeJwtPayload(token);
  const realmAccess = payload.realm_access as { roles?: unknown } | undefined;
  const roles = Array.isArray(realmAccess?.roles) ? realmAccess.roles : [];
  return roles.filter((role): role is string => typeof role === "string" && (APP_ROLES as readonly string[]).includes(role));
}

export function hasAnyRole(user: SessionUser | null | undefined, ...roles: string[]): boolean {
  return !!user && user.roles.some((role) => roles.includes(role));
}

function toSessionUser(user: User): SessionUser {
  const profile = user.profile;
  const username = (profile.preferred_username as string | undefined) ?? profile.sub;
  return {
    username,
    displayName: (profile.name as string | undefined) ?? username,
    roles: rolesFromAccessToken(user.access_token)
  };
}

export function createUserManager(config: PlantaxConfig): UserManager {
  const origin = window.location.origin;
  return new UserManager({
    authority: config.oidc.authority,
    client_id: config.oidc.clientId,
    redirect_uri: `${origin}/`,
    post_logout_redirect_uri: `${origin}/`,
    response_type: "code",
    scope: "openid profile",
    automaticSilentRenew: true,
    userStore: new WebStorageStateStore({ store: window.sessionStorage })
  });
}

function isSigninCallback(location: Location): boolean {
  const params = new URLSearchParams(location.search);
  return params.has("code") && params.has("state");
}

export async function startOidcSession(config: PlantaxConfig): Promise<AuthSession | null> {
  const manager = createUserManager(config);
  if (isSigninCallback(window.location)) {
    await manager.signinRedirectCallback();
    window.history.replaceState(null, "", window.location.pathname + window.location.hash);
  }
  const user = await manager.getUser();
  if (!user || user.expired) {
    await manager.signinRedirect({ state: window.location.hash });
    return null;
  }
  return {
    user: toSessionUser(user),
    async getAccessToken() {
      const current = await manager.getUser();
      if (current && !current.expired) {
        return current.access_token;
      }
      try {
        const renewed = await manager.signinSilent();
        return renewed?.access_token ?? null;
      } catch {
        return null;
      }
    },
    logout: () => manager.signoutRedirect()
  };
}

export function createDevSession(config: PlantaxConfig): AuthSession {
  return {
    user: { username: config.mock ? "demo" : "local-dev", displayName: config.mock ? "Demo" : "Local Dev", roles: config.devRoles },
    getAccessToken: async () => null,
    logout: async () => undefined
  };
}
