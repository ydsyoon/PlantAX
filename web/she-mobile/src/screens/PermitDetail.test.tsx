import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { createApiClient } from "../api/http";
import { createSheApi } from "../api/sheApi";
import { createIdentityStore, MOCK_USERS } from "../app/identity";
import { ServicesContext, type AppServices } from "../app/services";
import { resolveConfig } from "../config/runtimeConfig";
import { createI18n } from "../i18n";
import { MockSheBackend } from "../mock/mockShe";
import { Outbox } from "../offline/outbox";
import { PermitDetail } from "./PermitDetail";

afterEach(cleanup);

let counter = 0;

function renderDetail(permitNo: string, role: keyof typeof MOCK_USERS) {
  const mock = new MockSheBackend({ latencyMs: 0 });
  const identity = createIdentityStore(MOCK_USERS[role]);
  const config = resolveConfig({ mock: true }, { protocol: "http:", host: "localhost", search: "" });
  const services: AppServices = {
    config,
    session: { user: identity.get(), getAccessToken: async () => null, logout: async () => undefined },
    identity,
    api: createSheApi(createApiClient(mock.transport(() => identity.get()), async () => null)),
    outbox: new Outbox(`dom-${(counter += 1)}`),
    mock
  };
  render(
    <I18nextProvider i18n={createI18n("ko")}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ServicesContext.Provider value={services}>
          <PermitDetail permitNo={permitNo} navigate={() => undefined} />
        </ServicesContext.Provider>
      </QueryClientProvider>
    </I18nextProvider>
  );
  return { mock, identity };
}

describe("PermitDetail role gating", () => {
  it("disables approve for an operator and explains the missing role", async () => {
    renderDetail("PTW-2026-0006", "OPERATOR");
    const approve = await screen.findByRole("button", { name: /^승인/ });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    expect(approve.textContent).toContain("PERMIT_AUTHORITY/ADMIN");
    expect((screen.getByRole("button", { name: /가스측정 입력/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("lets a permit authority approve and shows the SIMOPS 409 clearly", async () => {
    renderDetail("PTW-2026-0006", "PERMIT_AUTHORITY");
    const approve = await screen.findByRole("button", { name: /^승인/ });
    expect((approve as HTMLButtonElement).disabled).toBe(false);
    await act(async () => {
      fireEvent.click(approve);
    });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("SIMOPS_CONFLICT");
    expect(alert.textContent).toContain("PTW-2026-0007");
  });

  it("shows GAS_TEST_REQUIRED when approving after a failed gas test", async () => {
    renderDetail("PTW-2026-0003", "ADMIN");
    fireEvent.click(await screen.findByRole("button", { name: /^승인/ }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("GAS_TEST_REQUIRED"));
  });

  it("offers risk confirmation only to the safety manager", async () => {
    renderDetail("PTW-2026-0009", "SAFETY_MANAGER");
    const confirm = await screen.findByRole("button", { name: /위험성평가 확인/ });
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: /^반려/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
