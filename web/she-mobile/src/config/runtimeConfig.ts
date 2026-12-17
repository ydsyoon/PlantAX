export interface PlantaxLinks {
  console: string;
  grafana: string;
  camunda: string;
  ignition: string;
  twin: string;
  mobile: string;
}

export interface PlantaxConfig {
  apiBaseUrl: string;
  wsUrl: string;
  authEnabled: boolean;
  mock: boolean;
  devRoles: string[];
  oidc: { authority: string; clientId: string };
  links: PlantaxLinks;
}

export interface RawPlantaxConfig {
  apiBaseUrl?: string;
  wsUrl?: string;
  authEnabled?: boolean | string;
  mock?: boolean | string;
  devRoles?: string[] | string;
  oidc?: Partial<PlantaxConfig["oidc"]>;
  links?: Partial<PlantaxLinks>;
}

declare global {
  interface Window {
    __PLANTAX_CONFIG__?: RawPlantaxConfig;
  }
}

const DEFAULT_LINKS: PlantaxLinks = {
  console: "http://localhost:3000",
  grafana: "http://localhost:3300",
  camunda: "http://localhost:8090",
  ignition: "http://localhost:8088",
  twin: "http://localhost:3001",
  mobile: "http://localhost:3002"
};

function toBoolean(value: boolean | string | undefined, fallback: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return ["true", "1", "yes", "on"].includes(value.trim().toLowerCase());
  }
  return fallback;
}

function toRoles(value: string[] | string | undefined): string[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    return value.split(",").map((role) => role.trim()).filter(Boolean);
  }
  return ["ADMIN"];
}

export function deriveWsUrl(apiBaseUrl: string, location: Pick<Location, "protocol" | "host">): string {
  if (apiBaseUrl) {
    return `${apiBaseUrl.replace(/^http/, "ws").replace(/\/$/, "")}/ws`;
  }
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}

export function resolveConfig(raw: RawPlantaxConfig | undefined, location: Pick<Location, "protocol" | "host" | "search">): PlantaxConfig {
  const source = raw ?? {};
  const params = new URLSearchParams(location.search);
  const apiBaseUrl = (source.apiBaseUrl ?? "").replace(/\/$/, "");
  const mockParam = params.get("mock");
  return {
    apiBaseUrl,
    wsUrl: source.wsUrl && source.wsUrl.trim() !== "" ? source.wsUrl : deriveWsUrl(apiBaseUrl, location),
    authEnabled: toBoolean(source.authEnabled, false),
    mock: mockParam !== null ? toBoolean(mockParam, true) : toBoolean(source.mock, false),
    devRoles: toRoles(source.devRoles),
    oidc: {
      authority: source.oidc?.authority ?? "http://localhost:8180/realms/plantax",
      clientId: source.oidc?.clientId ?? "plantax-web"
    },
    links: { ...DEFAULT_LINKS, ...source.links }
  };
}

let cached: PlantaxConfig | null = null;

export function getConfig(): PlantaxConfig {
  if (!cached) {
    cached = resolveConfig(window.__PLANTAX_CONFIG__, window.location);
  }
  return cached;
}
