import { createContext, useContext, useSyncExternalStore } from "react";
import type { AuthSession } from "../auth/auth";
import type { PlantaxConfig } from "../config/runtimeConfig";
import type { TwinApi } from "../api/twinApi";
import type { LiveAction, LiveState, Store } from "../live/liveStore";
import type { MockPlant } from "../mock/mockPlant";

export interface AppServices {
  config: PlantaxConfig;
  session: AuthSession;
  api: TwinApi;
  liveStore: Store<LiveState, LiveAction>;
  mockPlant: MockPlant | null;
}

export const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) {
    throw new Error("ServicesContext missing");
  }
  return services;
}

export function useLive<T>(selector: (state: LiveState) => T): T {
  const { liveStore } = useServices();
  return useSyncExternalStore(
    liveStore.subscribe,
    () => selector(liveStore.getState()),
    () => selector(liveStore.getState())
  );
}
