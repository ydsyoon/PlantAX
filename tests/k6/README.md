# k6 시나리오

| 파일 | 목적 | 기준 |
|---|---|---|
| `api-load.js` | 운영콘솔 조회 부하 (게이트웨이 경유, 최대 50 VU) | 읽기 p95 < 300 ms, 시계열 p95 < 500 ms, 오류율 < 1% |
| `ptw-flow.js` | 작업허가 E2E: 생성 → 위험성평가 확정 → 가스측정 FAIL → 승인 409 → 재측정 PASS → LOTO → 승인 | 모든 check 통과 |

```powershell
docker run --rm -i --network host -v ${PWD}:/scripts grafana/k6:1.8.3 run /scripts/api-load.js
```

인증 없이 실행: `-e AUTH_ENABLED=false` (게이트웨이 `PLANTAX_AUTH=none`).
