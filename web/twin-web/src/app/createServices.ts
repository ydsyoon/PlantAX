import { createApiClient, fetchTransport } from "../api/http";
import { createTwinApi } from "../api/twinApi";
import type { AuthSession } from "../auth/auth";
import type { PlantaxConfig } from "../config/runtimeConfig";
import { createLiveStore } from "../live/liveStore";
import { createMockTransport } from "../mock/mockBackend";
import { MockPlant } from "../mock/mockPlant";
import type { AppServices } from "./services";

export function createServices(config: PlantaxConfig, session: AuthSession): AppServices {
  const mockPlant = config.mock ? new MockPlant() : null;
  const transport = mockPlant ? createMockTransport(mockPlant) : fetchTransport(config.apiBaseUrl);
  const client = createApiClient(transport, () => session.getAccessToken());
  return {
    config,
    session,
    api: createTwinApi(client),
    liveStore: createLiveStore(),
    mockPlant
  };
}
