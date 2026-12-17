import { createApiClient, fetchTransport } from "../api/http";
import { createSheApi } from "../api/sheApi";
import type { AuthSession } from "../auth/auth";
import type { PlantaxConfig } from "../config/runtimeConfig";
import { MockSheBackend } from "../mock/mockShe";
import { Outbox } from "../offline/outbox";
import { createIdentityStore, MOCK_USERS } from "./identity";
import type { AppServices } from "./services";

export function createServices(config: PlantaxConfig, session: AuthSession): AppServices {
  const mock = config.mock ? new MockSheBackend() : null;
  const initialUser = mock ? MOCK_USERS[config.devRoles.find((role) => role in MOCK_USERS) ?? "ADMIN"] : session.user;
  const identity = createIdentityStore(initialUser);
  const transport = mock ? mock.transport(() => identity.get()) : fetchTransport(config.apiBaseUrl);
  const client = createApiClient(transport, () => session.getAccessToken());
  return {
    config,
    session,
    identity,
    api: createSheApi(client),
    outbox: new Outbox(),
    mock
  };
}
