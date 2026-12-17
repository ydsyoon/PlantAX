import http from "k6/http";
import { check, group, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const TOKEN_URL = __ENV.TOKEN_URL || "http://localhost:8180/realms/plantax/protocol/openid-connect/token";
const AUTH_ENABLED = (__ENV.AUTH_ENABLED || "true") === "true";

export const options = {
  scenarios: {
    operators: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: 20 },
        { duration: "2m", target: 50 },
        { duration: "30s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:read}": ["p(95)<300"],
    "http_req_duration{kind:series}": ["p(95)<500"],
  },
};

export function setup() {
  if (!AUTH_ENABLED) {
    return { headers: {} };
  }
  const response = http.post(TOKEN_URL, {
    grant_type: "password",
    client_id: "plantax-cli",
    username: __ENV.PLANTAX_USER || "op1",
    password: __ENV.PLANTAX_PASSWORD || "op1",
  });
  check(response, { "token issued": (r) => r.status === 200 });
  return { headers: { Authorization: `Bearer ${response.json("access_token")}` } };
}

const readEndpoints = [
  "/api/historian/tags/latest",
  "/api/production/kpi/today",
  "/api/asset/equipment",
  "/api/asset/work-orders",
  "/api/she/permits",
  "/api/she/gas/detectors",
  "/api/production/softsensor/latest",
];

export default function (data) {
  const params = (kind) => ({ headers: data.headers, tags: { kind } });

  group("dashboard reads", () => {
    for (const path of readEndpoints) {
      const response = http.get(`${BASE_URL}${path}`, params("read"));
      check(response, { [`${path} 200`]: (r) => r.status === 200 });
    }
  });

  group("trend query", () => {
    const to = Date.now();
    const from = to - 15 * 60 * 1000;
    const response = http.get(
      `${BASE_URL}/api/historian/series?tags=P-101.VIB,P-101.BRG_TEMP,H-101.O2&from=${from}&to=${to}&bucket=10s`,
      params("series"),
    );
    check(response, { "series 200": (r) => r.status === 200 });
  });

  sleep(1);
}
