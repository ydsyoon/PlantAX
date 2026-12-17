# PlantAX 버전 고정표 (2026-12-17 확인)

> 모든 컴포넌트는 이 표의 버전을 사용한다. 각 저장소(Maven Central, PyPI, npm, NuGet, Docker Hub, MCR)에서 2026-12-17에 최신 안정 버전을 조회한 뒤, 서로 호환되는 조합으로 확정했다. 버전을 올릴 때는 이 표부터 고친다.

## 런타임

| 구분 | 버전 | 근거 |
|---|---|---|
| JDK | Temurin 25.0.5 LTS (`eclipse-temurin:25-jre`) | Spring Boot 4.2 / Camunda 8.10 기준선 |
| Gradle | 9.9.4 (Wrapper, Kotlin DSL, Kotlin 2.4) | Java 25 지원 |
| .NET SDK | 11.0.101 (`mcr.microsoft.com/dotnet/aspnet:11.0`, `sdk:11.0`) | C# 15 |
| Python | 3.14 (`python:3.14-slim`) | 3.15는 Airflow 3.4가 미지원(`!=3.15.*`) → 3.14 확정 |
| Node.js | 26.15 LTS (`node:26-alpine`) | |

## Java (Maven Central)

| 라이브러리 | 버전 |
|---|---|
| Spring Boot | 4.2.0 |
| Spring Cloud | 2026.0.0 (Boot 4.2.0 대응 릴리스 트레인) |
| io.spring.dependency-management | 1.1.7 |
| Camunda Spring Boot Starter | 8.10.13 |
| Oracle JDBC (ojdbc17) | 23.26.4.0.0 |
| Flyway (core / database-oracle / database-postgresql) | Boot 4.2 관리 버전 |
| springdoc-openapi-starter-webmvc-ui | 3.3.0 |
| Testcontainers | 2.0.5 |

## C# (NuGet)

| 패키지 | 버전 |
|---|---|
| OPCFoundation.NetStandard.Opc.Ua.Server / Client / Configuration | 2.0.4 |
| MQTTnet | 5.2.0.1603 |
| Grpc.Net.Client | 2.85.0 |
| Grpc.Tools | 2.86.0 |
| Google.Protobuf | 3.37.0 |
| Microsoft.Data.Sqlite | 11.0.1 |
| prometheus-net.AspNetCore | 8.2.1 |
| xunit.v3 | 4.0.4 |
| Microsoft.NET.Test.Sdk | 18.13.0 |
| OpenTelemetry.Extensions.Hosting | 1.22.0 |

## Python (PyPI, 3.14 휠 확인)

| 패키지 | 버전 |
|---|---|
| fastapi | 0.168.1 |
| uvicorn | 0.58.0 |
| pydantic | 2.14.4 |
| httpx | 0.29.0 |
| grpcio / grpcio-tools | 1.86.1 |
| pymodbus | 3.16.3 |
| numpy | 2.5.5 |
| scipy | 1.18.1 |
| torch | 2.15.0 (컨테이너는 CPU 휠 `--index-url https://download.pytorch.org/whl/cpu`) |
| scikit-learn | 1.10.0 |
| lightgbm | 4.7.0 |
| shap | 0.54.1 |
| pyomo | 6.11.0 (+ highspy 1.16.1 솔버) |
| mlflow | 3.18.2 |
| langgraph | 1.3.4 |
| oracledb | 26.2.0 (Thin 모드) |
| ultralytics | 8.4.244 (YOLO26) |
| opencv-python-headless | 5.1.0.95 |
| aiokafka | 0.15.0 |
| paho-mqtt | 2.2.0 |
| prometheus-client | 0.27.0 |
| apache-airflow | 3.4.1 |
| pytest | 9.2.0 |

## JavaScript / TypeScript (npm)

| 패키지 | 버전 |
|---|---|
| react / react-dom | 19.3.1 |
| vite | 8.4.4 |
| @vitejs/plugin-react | 6.3.1 |
| typescript | 7.0.2 |
| three | 0.187.0 |
| @react-three/fiber | 9.8.2 |
| @react-three/drei | 10.7.9 |
| @tanstack/react-query | 5.108.7 |
| echarts | 6.1.0 |
| i18next / react-i18next | 27.2.13 / 18.0.3 |
| @stomp/stompjs | 7.5.0 |
| oidc-client-ts | 3.5.0 |
| vite-plugin-pwa | 2.0.0 |
| vitest | 5.1.2 |
| @playwright/test | 1.66.0 |
| eslint | 10.17.0 |

## 컨테이너 이미지

| 이미지 | 태그 | 라이선스 형태 |
|---|---|---|
| hivemq/hivemq4 | 4.58.0 | Enterprise, 무라이선스 평가 모드(25 커넥션) |
| hivemq/hivemq-edge | 2026.18 | Apache 2.0 |
| confluentinc/cp-server | 8.4.1 | Developer License(단일 브로커 무기한) |
| confluentinc/cp-schema-registry | 8.4.1 | Confluent Community License |
| confluentinc/cp-kafka-connect | **7.9.11** | + `confluentinc/kafka-connect-mqtt` 1.7.11 (상용 커넥터, 단일 브로커 Developer License). 아래 호환성 결정 참조 |
| gvenzl/oracle-free | 23.26.4-slim-faststart | Oracle AI Database 26ai Free |
| timescale/timescaledb | 2.32.3-pg18 | Timescale License(Community) |
| keycloak/keycloak | 26.8.3 | Apache 2.0 |
| camunda/camunda | 8.10.13 | Self-Managed 비운영 무료 |
| inductiveautomation/ignition | 8.3.11 | 트라이얼 모드 |
| ollama/ollama | 0.40.23 | MIT |
| grafana/grafana-oss | 13.0.2 | AGPL |
| nginx | 1.30-alpine | |
| ghcr.io/mlflow/mlflow | v3.18.1 (서버 이미지 최신 태그. 클라이언트 mlflow 3.18.2와 패치 호환) | Apache 2.0 |
| apache/airflow | 3.4.1-python3.14 | Apache 2.0 |
| nodered/node-red | 4.1.19-22 | Apache 2.0 |
| otel/opentelemetry-collector-contrib | 0.167.0 | Apache 2.0 |
| prom/prometheus | v3.17.0 | Apache 2.0 |
| grafana/loki | 3.7.11 | AGPL |
| grafana/tempo | 2.9.5 | AGPL |
| grafana/k6 | 1.8.3 | AGPL |
| alpine/helm (차트 검증) | 4.3.3 | Apache 2.0 |
| Argo CD | v3.6.7 | Apache 2.0 |

## 호환성 결정 기록

| 날짜 | 대상 | 결정 | 검증 근거 |
|---|---|---|---|
| 2026-12-17 | Kafka Connect 워커 | 브로커·Schema Registry는 8.4.1, Connect 워커만 **7.9.11** | MQTT Source Connector 1.7.11(최신)이 번들한 `confluent-licensing-new-7.5.8`이 Kafka 4.x에서 제거된 `KafkaBasedLog` 생성자를 호출 → cp-kafka-connect 8.4.1·8.3.3에서 `NoSuchMethodError`로 FAILED. 7.9.11(Kafka 3.9 API)에서 3개 커넥터 RUNNING, HiveMQ → `plant.gas.raw` 종단 전달(키=MQTT 토픽) 확인. Connect 워커는 클라이언트이므로 8.4.1 브로커와 혼용 지원 범위 |
| 2026-12-17 | Python | 3.14 확정 | apache-airflow 3.4.1 `requires_python: !=3.15.*` |
| 2026-12-17 | Tempo | 2.9.5 | Tempo 3.x는 설정 체계가 바뀌어 단일 바이너리 로컬 구성 예제가 2.x 기준. 관측성은 부가 프로필이므로 안정 설정 우선 |
