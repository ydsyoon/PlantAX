import http from "k6/http";
import { check, fail, sleep } from "k6";

const BASE_URL = __ENV.BASE_URL || "http://localhost:8080";
const TOKEN_URL = __ENV.TOKEN_URL || "http://localhost:8180/realms/plantax/protocol/openid-connect/token";

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: { checks: ["rate==1"] },
};

function token(user) {
  const response = http.post(TOKEN_URL, { grant_type: "password", client_id: "plantax-cli", username: user, password: user });
  if (response.status !== 200) {
    fail(`token for ${user}: ${response.status}`);
  }
  return { headers: { Authorization: `Bearer ${response.json("access_token")}`, "Content-Type": "application/json" } };
}

export default function () {
  const maintainer = token("mt1");
  const safety = token("sm1");
  const authority = token("pa1");
  const now = Date.now();

  const created = http.post(`${BASE_URL}/api/she/permits`, JSON.stringify({
    equipmentId: "P-101",
    workType: "HOT",
    description: "P-101 베어링 교체 및 용접 보수",
    plannedStart: new Date(now + 3600_000).toISOString(),
    plannedEnd: new Date(now + 4 * 3600_000).toISOString(),
  }), maintainer);
  check(created, { "permit created": (r) => r.status === 201 });
  const permitNo = created.json("permitNo");

  let status = created.json("status");
  for (let attempt = 0; attempt < 60 && status === "REQUESTED"; attempt++) {
    sleep(1);
    status = http.get(`${BASE_URL}/api/she/permits/${permitNo}`, maintainer).json("status");
  }
  check(status, { "risk assessment drafted": (s) => s === "RISK_ASSESSED" });

  check(http.post(`${BASE_URL}/api/she/permits/${permitNo}/risk-assessment/confirm`, null, safety),
    { "risk confirmed": (r) => r.status === 200 });

  const failing = http.post(`${BASE_URL}/api/she/permits/${permitNo}/gas-tests`,
    JSON.stringify({ h2sPpm: 15, lelPct: 0, o2Pct: 20.9, measuredBy: "mt1", detectorId: "GD-101" }), maintainer);
  check(failing, { "gas test FAIL recorded": (r) => r.status === 201 && r.json("result") === "FAIL" });

  check(http.post(`${BASE_URL}/api/she/permits/${permitNo}/approve`, null, authority),
    { "approval blocked": (r) => r.status === 409 });

  const passing = http.post(`${BASE_URL}/api/she/permits/${permitNo}/gas-tests`,
    JSON.stringify({ h2sPpm: 0.5, lelPct: 0, o2Pct: 20.9, measuredBy: "mt1", detectorId: "GD-101" }), maintainer);
  check(passing, { "gas test PASS": (r) => r.status === 201 && r.json("result") === "PASS" });

  check(http.post(`${BASE_URL}/api/she/permits/${permitNo}/loto`, JSON.stringify({
    points: [{ tag: "P-101-MV-01", isolationType: "VALVE", lockNo: "L-0101" }, { tag: "P-101-MCC", isolationType: "ELECTRICAL", lockNo: "L-0102" }],
    verifiedBy: "mt1",
  }), maintainer), { "loto verified": (r) => r.status === 200 });

  const approved = http.post(`${BASE_URL}/api/she/permits/${permitNo}/approve`, null, authority);
  check(approved, { "permit approved": (r) => r.status === 200 && r.json("status") === "APPROVED" });
}
