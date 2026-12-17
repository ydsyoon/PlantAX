# ADR-0001 OT 수집 계층 언어로 C# (.NET 11) 채택

- 상태: 승인 (2027-01-22, 설계 단계 W3)
- 결정자: 수행사 아키텍트(A), PL, 고객 IT팀·OT보안 담당(C)
- 관련: [interface-spec §4·§10](../architecture/interface-spec.md), [versions.md](../architecture/versions.md), DESIGN §3.2

## 맥락

- 가상 고객 "울산 ○○에너지 정유공장"의 L2~L3 영역 서버는 Windows Server 중심이며, 운영 중인 DCS·SCADA 벤더 도구도 Windows 기반이다.
- 수집 대상은 OPC UA(가상 플랜트 `plant-sim-opcua`)이고, 현장에서 가장 많이 검증된 OPC UA 스택은 OPC Foundation의 **UA .NET Standard** 레퍼런스 구현이다.
- 엣지 수집기는 네트워크 단절 시 24시간 Store&Forward, 데드밴드, Sparkplug 상태 관리(NBIRTH/NDEATH/bdSeq/seq)를 수행해야 하며, 장시간 무중단 동작이 필요하다.
- 엣지·OT 영역은 OPC Foundation 공식 스택을 갖춘 C#/.NET이 주력이며, 포트폴리오 전체에서 Java·C#·Python·TypeScript가 각자 명확한 역할을 가져야 한다.

## 결정

- `edge/plant-sim-opcua`(OPC UA 서버)와 `edge/edge-collector`(OPC UA 클라이언트 → MQTT)를 **C# 15 / .NET 11 Worker Service**로 구현한다.
- 패키지: `OPCFoundation.NetStandard.Opc.Ua.*` 2.0.4, `MQTTnet` 5.2, `Microsoft.Data.Sqlite`(S&F 버퍼), `prometheus-net`(메트릭).
- 컨테이너는 `mcr.microsoft.com/dotnet/aspnet:11.0` 기반 Linux 이미지로 배포하되, 동일 바이너리를 Windows 서비스로도 설치할 수 있게 한다.

## 대안

| 대안 | 기각 사유 |
|---|---|
| Java (Eclipse Milo) | 서비스 계층과 언어 통일 장점은 있으나 Windows 현장 서버 운영 관행·OPC UA 인증서 관리 도구와의 친화성이 낮음 |
| Python (asyncua) | 프로토타입은 빠르나 장시간 구독·GC·배포 단일 실행파일 측면에서 현장 상주 에이전트로 부적합 |
| Node-RED만 사용 | 시각적 연계 프로토타입에는 유용(`scada/node-red`에 보조로 유지)하나 S&F·Sparkplug 상태관리를 코드로 검증하기 어려움 |
| 상용 엣지(Kepware 등) | 무료 개발 라이선스 시간 제한·포트폴리오에서 구현 역량을 보여줄 수 없음 |

## 결과

- 장점: OPC UA 레퍼런스 스택 사용으로 상호운용성 리스크 감소, xUnit v3로 S&F·Sparkplug 시퀀스 단위 테스트 가능, 현장 Windows 서버 이관이 쉬움.
- 단점: 팀 내 C# 인력 의존(OT/엣지 개발 1명), Java 서비스와 공통 라이브러리 공유 불가 → 계약은 interface-spec와 JSON Schema로만 공유(ADR-0010, ADR-0012).
- 후속: 운영 전환 시 OPC UA 인증서 자동 신뢰를 해제해야 함(ADR-0011).
