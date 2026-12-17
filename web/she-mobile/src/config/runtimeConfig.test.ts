import { describe, expect, it } from "vitest";
import { deriveWsUrl, resolveConfig } from "./runtimeConfig";

const location = { protocol: "http:", host: "localhost:5175", search: "" };

describe("runtime config (§12)", () => {
  it("accepts the documented shape and fills console link and defaults", () => {
    const config = resolveConfig(
      {
        apiBaseUrl: "http://localhost:8080/",
        wsUrl: "ws://localhost:8080/ws",
        authEnabled: true,
        oidc: { authority: "http://localhost:8180/realms/plantax", clientId: "plantax-web" },
        links: { twin: "http://localhost:3001" }
      },
      location
    );
    expect(config).toMatchObject({ apiBaseUrl: "http://localhost:8080", wsUrl: "ws://localhost:8080/ws", authEnabled: true, mock: false });
    expect(config.links.console).toBe("http://localhost:3000");
    expect(config.oidc.clientId).toBe("plantax-web");
  });

  it("derives the websocket URL from the page origin when apiBaseUrl is relative", () => {
    expect(resolveConfig({}, location).wsUrl).toBe("ws://localhost:5175/ws");
    expect(deriveWsUrl("https://gw.example", location)).toBe("wss://gw.example/ws");
  });

  it("parses string flags rendered by the container entrypoint and the ?mock override", () => {
    const config = resolveConfig({ authEnabled: "false", mock: "true", devRoles: "OPERATOR, SAFETY_MANAGER" }, location);
    expect(config).toMatchObject({ authEnabled: false, mock: true, devRoles: ["OPERATOR", "SAFETY_MANAGER"] });
    expect(resolveConfig({ mock: true }, { ...location, search: "?mock=0" }).mock).toBe(false);
  });
});
