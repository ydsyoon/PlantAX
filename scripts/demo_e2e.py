import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

parser = argparse.ArgumentParser(description="PlantAX DESIGN §9 demo scenario through the API gateway")
parser.add_argument("--gateway", default="http://localhost:8080")
parser.add_argument("--token-url", default="http://localhost:8180/realms/plantax/protocol/openid-connect/token")
parser.add_argument("--no-auth", action="store_true")
parser.add_argument("--time-scale", type=int, default=1200)
parser.add_argument("--anomaly-timeout", type=int, default=420)
args = parser.parse_args()

_tokens = {}
results = []


def token(user):
    if args.no_auth:
        return None
    cached = _tokens.get(user)
    if cached and cached[1] > time.time() + 30:
        return cached[0]
    body = urllib.parse.urlencode({"grant_type": "password", "client_id": "plantax-cli", "username": user, "password": user}).encode()
    with urllib.request.urlopen(urllib.request.Request(args.token_url, data=body), timeout=15) as resp:
        payload = json.loads(resp.read())
    _tokens[user] = (payload["access_token"], time.time() + payload["expires_in"])
    return payload["access_token"]


def api(method, path, user="admin1", body=None, expect=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    bearer = token(user)
    if bearer:
        headers["Authorization"] = "Bearer " + bearer
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(args.gateway + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status, raw = resp.status, resp.read()
    except urllib.error.HTTPError as err:
        status, raw = err.code, err.read()
    parsed = json.loads(raw) if raw and raw[:1] in (b"{", b"[") else raw.decode(errors="replace")
    if expect is not None and status != expect:
        raise AssertionError(f"{method} {path} as {user}: expected {expect}, got {status} {str(parsed)[:300]}")
    return status, parsed


def step(name, ok, detail):
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + " — " + detail, flush=True)


def wait_for(predicate, timeout, interval=5):
    deadline = time.time() + timeout
    while time.time() < deadline:
        value = predicate()
        if value:
            return value
        time.sleep(interval)
    return None


def scenario_equipment():
    api("POST", "/api/sim/reset", "op1", expect=200)
    api("POST", "/api/sim/time-scale", "op1", {"scale": args.time_scale}, expect=200)
    api("POST", "/api/sim/scenarios/pump-degradation", "op1", {"durationSimHours": 48}, expect=200)

    def anomaly_raised():
        _, scores = api("GET", "/api/ai/anomaly/scores/latest", "op1", expect=200)
        for score in scores:
            if score.get("equipmentId") == "P-101" and score.get("severity") in ("WARNING", "CRITICAL"):
                return score
        return None

    score = wait_for(anomaly_raised, args.anomaly_timeout)
    if not score:
        step("1-2 설비 이상탐지", False, "P-101 WARNING not raised in time")
        return
    _, state = api("GET", "/api/sim/state", "op1", expect=200)
    progress = state["scenarios"]["pumpDegradation"]["progress"]
    lead = 48 * (1 - progress)
    top = max(score.get("contributions", []), key=lambda c: c["value"], default={})
    step("1-2 설비 이상탐지", lead >= 24,
         f"severity={score['severity']} score={score['score']:.2f} at d={progress:.3f}, lead≈{lead:.1f} sim h, RUL={score.get('rulHours')}, top tag={top.get('tag')}")

    def pdm_work_order():
        _, orders = api("GET", "/api/asset/work-orders", "mt1", expect=200)
        items = orders if isinstance(orders, list) else orders.get("items", orders.get("content", []))
        return next((o for o in items if o.get("equipmentId") == "P-101" and o.get("type") == "PDM"
                     and o.get("status") not in ("COMPLETED", "EVALUATED", "CANCELLED", "REJECTED")), None)

    order = wait_for(pdm_work_order, 60)
    step("2 예지보전 WO 자동 생성", bool(order),
         f"{order.get('woNo')} {order.get('status')} {order.get('priority')}" if order else "no open PDM WO for P-101")
    api("POST", "/api/sim/time-scale", "op1", {"scale": 60}, expect=200)
    return order


def scenario_permit(order):
    release_active_permits("P-101")
    now = datetime.now(timezone.utc)
    status, permit = api("POST", "/api/she/permits", "mt1", {
        "equipmentId": "P-101",
        "workType": "HOT",
        "description": "P-101 베어링 교체 및 커플링 용접 보수 (예지보전 후속)",
        "plannedStart": (now + timedelta(hours=1)).isoformat(),
        "plannedEnd": (now + timedelta(hours=5)).isoformat(),
        "workOrderNo": order.get("woNo") if order else None,
    }, expect=201)
    permit_no = permit["permitNo"]

    def assessed():
        _, current = api("GET", f"/api/she/permits/{permit_no}", "mt1", expect=200)
        return current if current["status"] != "REQUESTED" else None

    current = wait_for(assessed, 90, 3)
    risk = (current or {}).get("riskAssessment") or {}
    step("3 PTW 위험성평가 AI 초안", bool(current) and current["status"] == "RISK_ASSESSED" and bool(risk.get("hazards")),
         f"{permit_no} model={risk.get('model')} hazards={len(risk.get('hazards', []))} sources={[s.get('docId') for s in risk.get('sources', [])][:3]}")

    api("POST", f"/api/she/permits/{permit_no}/risk-assessment/confirm", "sm1", expect=200)
    _, failed = api("POST", f"/api/she/permits/{permit_no}/gas-tests", "mt1",
                    {"h2sPpm": 15.0, "lelPct": 0.0, "o2Pct": 20.9, "measuredBy": "mt1", "detectorId": "GD-101"}, expect=201)
    blocked_status, blocked = api("POST", f"/api/she/permits/{permit_no}/approve", "pa1")
    step("4 가스측정 초과 시 승인 차단", failed["result"] == "FAIL" and blocked_status == 409,
         f"result={failed['result']} violations={failed.get('violations')} approve→{blocked_status} {blocked.get('code') if isinstance(blocked, dict) else blocked}")

    _, passed = api("POST", f"/api/she/permits/{permit_no}/gas-tests", "mt1",
                    {"h2sPpm": 0.5, "lelPct": 0.0, "o2Pct": 20.9, "measuredBy": "mt1", "detectorId": "GD-101"}, expect=201)
    api("POST", f"/api/she/permits/{permit_no}/loto", "mt1", {
        "points": [{"tag": "P-101-MV-01", "isolationType": "VALVE", "lockNo": "L-0101"},
                   {"tag": "P-101-MCC", "isolationType": "ELECTRICAL", "lockNo": "L-0102"}],
        "verifiedBy": "mt1"}, expect=200)
    approve_status, approved = api("POST", f"/api/she/permits/{permit_no}/approve", "pa1")
    step("4 재측정·LOTO 후 허가 승인", passed["result"] == "PASS" and approve_status == 200 and approved.get("status") == "APPROVED",
         f"gas={passed['result']} approve→{approve_status} status={approved.get('status') if isinstance(approved, dict) else approved}")

    api("POST", f"/api/she/permits/{permit_no}/start", "mt1", expect=200)
    _, closed = api("POST", f"/api/she/permits/{permit_no}/close", "mt1", expect=200)
    step("4 작업 개시·종료 (허가 수명주기 완료)", closed.get("status") == "CLOSED",
         f"status={closed.get('status')} processInstance={closed.get('processInstanceKey')}")


def release_active_permits(equipment_id):
    for status, action in [("IN_PROGRESS", "close"), ("APPROVED", "cancel")]:
        _, items = api("GET", f"/api/she/permits?status={status}", "admin1", expect=200)
        for item in items:
            if item.get("equipmentId") == equipment_id:
                api("POST", f"/api/she/permits/{item['permitNo']}/{action}", "admin1", {"reason": "시연 재실행 정리"})


def scenario_vision():
    _, before = api("GET", "/api/she/ppe/violations?hours=1", "sm1", expect=200)
    _, event = api("POST", "/api/ai/vision/simulate", "sm1",
                   {"cameraId": "CAM-01", "zone": "P-101 정비구역", "scenario": "NO_HELMET"}, expect=200)

    def stored():
        _, after = api("GET", "/api/she/ppe/violations?hours=1", "sm1", expect=200)
        return after if len(after) > len(before) else None

    after = wait_for(stored, 60, 3)
    step("5 PPE 미착용 탐지 → SHE 적재", bool(after),
         f"vision violations={[v.get('violation') for v in event.get('violations', [])] if isinstance(event, dict) else event} → she-svc events {len(before)}→{len(after or before)}")


def scenario_softsensor():
    _, before = api("GET", "/api/ai/softsensor/latest", "op1", expect=200)
    api("POST", "/api/sim/scenarios/bypass", "op1", {"active": True}, expect=200)
    api("POST", "/api/sim/time-scale", "op1", {"scale": 600}, expect=200)
    time.sleep(40)
    _, after = api("GET", "/api/ai/softsensor/latest", "op1", expect=200)
    _, production = api("GET", "/api/production/softsensor?hours=1", "op1", expect=200)
    api("POST", "/api/sim/scenarios/bypass", "op1", {"active": False}, expect=200)
    api("POST", "/api/sim/time-scale", "op1", {"scale": 60}, expect=200)
    delta = after["value"] - before["value"]
    step("6 바이패스 운전 → 소프트센서 품질 영향 추정", delta > 2 and len(production) > 0,
         f"T95 {before['value']:.1f} → {after['value']:.1f} °C (Δ{delta:+.1f}), CI [{after['ciLo']:.1f}, {after['ciHi']:.1f}], production-svc rows={len(production)}")


def scenario_energy():
    _, rec = api("GET", "/api/ai/energy/recommendation", "op1", expect=200)
    savings = rec["savings"]
    step("7 가열로 O2 권장값", 1.5 <= rec["recommended"]["o2"] < rec["current"]["o2"] and savings["fuelPct"] > 2,
         f"O2 {rec['current']['o2']:.1f}→{rec['recommended']['o2']:.1f}%, 연료 {savings['fuelPct']}% ↓, {savings['krwPerDay']:,} KRW/일, CO2 {savings['co2Tpd']} t/일")
    _, moc = api("POST", "/api/she/mocs", "mt1", {
        "title": "H-101 배가스 O2 설정값 하향 (AI 권장)", "equipmentId": "H-101", "changeType": "SETPOINT",
        "before": f"H-101.O2_SP={rec['current']['o2']:.1f}", "after": f"H-101.O2_SP={rec['recommended']['o2']:.1f}",
        "reason": "ai-energy 권장값 적용, CO 100ppm 제약 확인"}, expect=201)
    moc_id = moc.get("id") or moc.get("mocNo")
    api("POST", f"/api/she/mocs/{moc_id}/approve", "sm1", expect=200)
    _, state = api("GET", "/api/sim/state", "op1", expect=200)
    applied = state["setpoints"]["H-101.O2_SP"]
    step("7 MOC 승인 → 설정값 적용", abs(applied - rec["recommended"]["o2"]) < 0.11, f"MOC {moc_id} → process-sim H-101.O2_SP={applied}")
    api("POST", "/api/sim/setpoints", "op1", {"H-101.O2_SP": 4.0}, expect=200)


def scenario_events():
    _, events = api("GET", "/api/historian/events?limit=200", "op1", expect=200)
    items = events if isinstance(events, list) else events.get("items", [])
    kinds = sorted({e.get("kind") for e in items})
    step("8 이벤트 동기화 (트윈·콘솔 공통 스트림)", {"ANOMALY", "PLANT_EVENT"} <= set(kinds), f"historian event kinds={kinds}")


def main():
    order = None
    for name, run in [("equipment", lambda: scenario_equipment()), ("permit", None), ("vision", scenario_vision),
                      ("softsensor", scenario_softsensor), ("energy", scenario_energy), ("events", scenario_events)]:
        try:
            if name == "equipment":
                order = run()
            elif name == "permit":
                scenario_permit(order)
            else:
                run()
        except Exception as error:
            step(name, False, f"{type(error).__name__}: {error}")
    api("POST", "/api/sim/reset", "op1")
    api("POST", "/api/sim/time-scale", "op1", {"scale": 60})
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} steps passed")
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    main()
