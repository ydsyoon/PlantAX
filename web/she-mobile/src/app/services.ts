import { createContext, useContext, useSyncExternalStore } from "react";
import type { AuthSession, SessionUser } from "../auth/auth";
import type { PlantaxConfig } from "../config/runtimeConfig";
import type { SheApi } from "../api/sheApi";
import type { Outbox } from "../offline/outbox";
import type { MockSheBackend } from "../mock/mockShe";
import type { IdentityStore } from "./identity";

export interface AppServices {
  config: PlantaxConfig;
  session: AuthSession;
  identity: IdentityStore;
  api: SheApi;
  outbox: Outbox;
  mock: MockSheBackend | null;
}

export const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error("ServicesContext missing");
  }
  return services;
}

export function useCurrentUser(): SessionUser {
  const { identity } = useServices();
  return useSyncExternalStore(identity.subscribe, identity.get, identity.get);
}
