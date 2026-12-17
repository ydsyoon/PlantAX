workspace "PlantAX" "정유·화학 플랜트 AI/DT 통합 플랫폼 (가상 고객: 울산 ○○에너지 정유공장). 계약 기준: docs/architecture/interface-spec.md" {

    !impliedRelationships true

    model {
        operator = person "운전원" "CDU 운전 감시, 품질·에너지 권고 확인 (OPERATOR / op1)" "Customer"
        maintainer = person "정비원" "예지보전 WO 처리, 작업허가 신청·가스측정·LOTO (MAINTAINER / mt1)" "Customer"
        safetyManager = person "안전관리자" "위험성평가 확정, 가스 경보·PPE 관제, MOC 승인 (SAFETY_MANAGER / sm1)" "Customer"
        permitAuthority = person "허가권자" "작업허가 승인·반려 (PERMIT_AUTHORITY / pa1)" "Customer"
        itAdmin = person "IT 운영자" "기동·모니터링·모델 운영 (ADMIN / admin1)" "Customer"

        githubModels = softwareSystem "GitHub Models" "선택 LLM 프로바이더(개발용 무료 할당). 고객 데이터 사용 금지 (ADR-0004)" "External"
        fieldSafety = softwareSystem "현장 F&G·DCS (법정 안전계통)" "PlantAX 범위 밖. 가스 경보의 1차 수단이며 PlantAX는 보조 수단" "External"

        plantax = softwareSystem "PlantAX" "OT/IT 데이터 플랫폼 + 생산·설비·SHE 도메인 + AI/DT 서비스" {

            group "Zone L0-L1 현장·제어 (시뮬레이션)" {
                processSim = container "process-sim" "CDU·가열로·펌프 물리모델, 시나리오(열화·바이패스·가스누출), 가스감지기 Modbus 서버" "Python 3.14, FastAPI, gRPC, pymodbus" "OT"
                plantSimOpcua = container "plant-sim-opcua" "ISA-95 주소공간(ULSAN/CDU/CDU-1) OPC UA 서버" "C# 15, .NET 11, OPC UA .NET Standard" "OT"
            }

            group "Zone L2-L3 OT 운영" {
                edgeCollector = container "edge-collector" "OPC UA 구독 → Sparkplug B(JSON) 발행, 데드밴드, Store&Forward 24h(SQLite)" "C# 15, .NET 11, MQTTnet" "OT"
                hivemqEdge = container "HiveMQ Edge" "가스감지기 Modbus TCP → MQTT 변환" "HiveMQ Edge 2026.18" "OT,Broker"
                ignition = container "Ignition SCADA" "운전원 HMI(Perspective), 공정 알람, L2 Tag Historian" "Ignition 8.3.11 (트라이얼)" "OT,UI"
                nodeRed = container "Node-RED" "현장 연계 프로토타입 플로우" "Node-RED 4.1" "OT"
                aiVision = container "ai-vision" "YOLO26 PPE 미착용·출입금지구역 탐지 → MQTT 이벤트" "Python 3.14, FastAPI, Ultralytics" "AI"
            }

            group "Zone L3.5 IT/OT DMZ" {
                hivemq = container "HiveMQ Broker" "OT/IT 경계 MQTT 브로커, Sparkplug 네임스페이스 spBv1.0/ULSAN" "HiveMQ Enterprise 4.58 (평가 모드 25 커넥션)" "Broker"
                kafkaConnect = container "Kafka Connect" "MQTT Source Connector 3종(mqtt-tags/gas/ppe), 키=MQTT 토픽" "cp-kafka-connect 7.9.11 + kafka-connect-mqtt 1.7.11 (ADR-0009)" "Broker"
            }

            group "Zone L4 IT 플랫폼" {
                kafka = container "Kafka" "이벤트 버스, 토픽 8개(보존 7일, RF 1)" "Confluent cp-server 8.4.1 KRaft (Developer License)" "Broker"
                schemaRegistry = container "Schema Registry" "토픽별 JSON Schema 계약 레지스트리(BACKWARD), 와이어 포맷 미사용 (ADR-0012)" "cp-schema-registry 8.4.1" "Broker"
                apiGateway = container "api-gateway" "라우팅, JWT 검증, 경로·역할 인가, CORS, X-User-* 헤더" "Java 25, Spring Cloud Gateway (Boot 4.2)" "Service"
                historianSvc = container "historian-svc" "태그·가스 시계열 적재, 1분 집계 발행, 조회 API, STOMP /topic/tags·/topic/events" "Java 25, Spring Boot 4.2" "Service"
                productionSvc = container "production-svc" "생산 KPI, 물질수지, 소프트센서 오차·재학습 트리거" "Java 25, Spring Boot 4.2, JPA" "Service"
                assetSvc = container "asset-svc" "설비마스터(ISO 14224), WO 라이프사이클, 예지보전 WO 자동 초안" "Java 25, Spring Boot 4.2, JPA" "Service"
                sheSvc = container "she-svc" "PTW(가스측정 게이트·LOTO·SIMOPS), 가스 경보, PPE, 사고, MOC" "Java 25, Spring Boot 4.2, Camunda starter 8.10" "Service"
                batchSvc = container "batch-svc" "dailyKpiJob, retentionJob, 일일 생산보고" "Java 25, Spring Batch" "Service"
                camunda = container "Camunda 8" "ptw-process·moc-process BPMN (선택, workflow 프로필)" "Camunda 8.10.13 Zeebe + Operate" "Service"
                aiAnomaly = container "ai-anomaly" "회전기기 이상탐지·RUL·기여 태그" "Python 3.14, FastAPI, PyTorch, scikit-learn" "AI"
                aiSoftsensor = container "ai-softsensor" "나프타 T95 추정·신뢰구간·SHAP" "Python 3.14, FastAPI, LightGBM" "AI"
                aiEnergy = container "ai-energy" "가열로 O2 최적 권고·What-if (CO ≤ 100, O2 ≥ 1.5)" "Python 3.14, FastAPI, SciPy, Pyomo" "AI"
                aiRag = container "ai-rag" "안전문서 RAG, PTW 위험성평가 초안, 추출형 폴백" "Python 3.14, FastAPI, LangGraph" "AI"
                ollama = container "Ollama" "로컬 LLM qwen3:1.7b, 임베딩 nomic-embed-text" "Ollama 0.40" "AI"
                mlflow = container "MLflow" "실험·모델 레지스트리(별칭 production/challenger)" "MLflow 3.18" "AI"
                airflow = container "Airflow" "주간 재학습 DAG" "Apache Airflow 3.4" "AI"
                oracle = container "Oracle AI Database" "스키마 PRODUCTION·ASSET·SHE·BATCH·RAG, AI Vector Search" "Oracle AI Database 26ai Free" "Database"
                timescale = container "TimescaleDB" "tag_value 하이퍼테이블, tag_value_1m 연속집계" "PostgreSQL 18 + TimescaleDB 2.32" "Database"
                keycloak = container "Keycloak" "plantax 렐름, OIDC, 역할 5종" "Keycloak 26.8" "Service"
            }

            group "사용자 접점" {
                consoleWeb = container "console-web" "운영콘솔 UI-01 ~ UI-11 (ko/en)" "React 19.3, TypeScript 7, Vite 8, ECharts" "UI"
                twinWeb = container "twin-web" "웹 3D 디지털트윈 UI-10" "React Three Fiber, three.js" "UI"
                sheMobile = container "she-mobile" "현장 PTW 결재·가스측정·QR 조회 M-01 ~ M-03" "React PWA" "Mobile"
            }

            group "관측성 (ops 프로필)" {
                otelCollector = container "OTel Collector" "트레이스·메트릭 수집" "OpenTelemetry Collector contrib" "Ops"
                prometheus = container "Prometheus" "메트릭 스크레이프, alerts.yml(SLO 알람 5종)" "Prometheus 3" "Ops"
                loki = container "Loki" "로그 저장" "Grafana Loki 3" "Ops"
                tempo = container "Tempo" "분산 트레이스 저장" "Grafana Tempo 2.9.5" "Ops"
                grafana = container "Grafana" "SLO 대시보드 plantax-slo" "Grafana OSS 13" "Ops"
            }
        }

        operator -> consoleWeb "KPI·P&ID·품질·에너지 화면 사용" "HTTPS"
        operator -> twinWeb "3D 트윈·What-if" "HTTPS"
        operator -> ignition "HMI 운전 감시" "HTTP (Perspective)"
        maintainer -> consoleWeb "설비 건전성·WO 처리" "HTTPS"
        maintainer -> sheMobile "PTW 신청·가스측정·LOTO" "HTTPS (PWA)"
        safetyManager -> consoleWeb "위험성평가 확정·가스/PPE 관제·MOC 승인" "HTTPS"
        permitAuthority -> sheMobile "허가 승인·반려" "HTTPS (PWA)"
        permitAuthority -> consoleWeb "허가 승인·반려" "HTTPS"
        itAdmin -> grafana "SLO·트레이스 확인" "HTTPS"
        itAdmin -> mlflow "모델 승격·롤백" "HTTPS"
        safetyManager -> fieldSafety "법정 가스 경보 대응(1차 수단)" "현장 절차"

        consoleWeb -> keycloak "로그인" "OIDC Authorization Code + PKCE"
        twinWeb -> keycloak "로그인" "OIDC PKCE"
        sheMobile -> keycloak "로그인" "OIDC PKCE"
        consoleWeb -> apiGateway "도메인·AI API 호출, 실시간 구독" "REST JSON, STOMP over WebSocket /ws"
        twinWeb -> apiGateway "태그·이벤트 구독, What-if" "STOMP /ws, REST"
        sheMobile -> apiGateway "PTW·가스측정 API" "REST JSON"

        apiGateway -> keycloak "JWK 조회·토큰 검증" "HTTP (JWKS)"
        apiGateway -> historianSvc "/api/historian/**, /ws" "HTTP, WebSocket"
        apiGateway -> productionSvc "/api/production/**" "HTTP"
        apiGateway -> assetSvc "/api/asset/**" "HTTP"
        apiGateway -> sheSvc "/api/she/**" "HTTP"
        apiGateway -> batchSvc "/api/batch/**" "HTTP"
        apiGateway -> aiAnomaly "/api/ai/anomaly/**" "HTTP"
        apiGateway -> aiSoftsensor "/api/ai/softsensor/**" "HTTP"
        apiGateway -> aiEnergy "/api/ai/energy/**" "HTTP"
        apiGateway -> aiRag "/api/ai/rag/** (SSE 포함)" "HTTP, SSE"
        apiGateway -> aiVision "/api/ai/vision/**" "HTTP"
        apiGateway -> processSim "/api/sim/** 시나리오 제어 (시연 전용 IT→OT, ADR-0011)" "HTTP"

        plantSimOpcua -> processSim "StreamTags 1초 스냅샷 구독" "gRPC :50051"
        edgeCollector -> plantSimOpcua "태그 구독 (Publishing 1000 ms)" "OPC UA opc.tcp :4840"
        ignition -> plantSimOpcua "태그 구독" "OPC UA opc.tcp :4840"
        hivemqEdge -> processSim "가스감지기 HR 0~5 폴링" "Modbus TCP :5020"
        edgeCollector -> hivemq "NBIRTH/DBIRTH/DDATA, NDEATH(LWT)" "MQTT QoS1, Sparkplug B JSON"
        hivemqEdge -> hivemq "plantax/gas/{detectorId}/{gas}" "MQTT bridge QoS1"
        aiVision -> hivemq "plantax/vision/ppe/{cameraId}" "MQTT QoS1"
        nodeRed -> hivemq "프로토타입 구독" "MQTT"
        kafkaConnect -> hivemq "spBv1.0/ULSAN/#, plantax/gas/#, plantax/vision/ppe/# 구독" "MQTT QoS1, persistent session"
        kafkaConnect -> kafka "plant.tag.raw, plant.gas.raw, she.ppe.violation 발행" "Kafka protocol :9092"
        schemaRegistry -> kafka "_schemas 저장" "Kafka protocol"

        historianSvc -> kafka "plant.tag.raw·plant.gas.raw·asset.anomaly·she.*·prod.softsensor·plant.event 소비, plant.tag.1m 발행" "Kafka, JSON"
        historianSvc -> timescale "적재·조회" "JDBC"
        productionSvc -> kafka "plant.tag.1m·prod.softsensor 소비, plant.event 발행" "Kafka, JSON"
        productionSvc -> oracle "PRODUCTION 스키마" "JDBC (ojdbc17)"
        productionSvc -> processSim "실험실 결과 30초 폴링 /api/sim/lab/latest" "HTTP"
        assetSvc -> kafka "asset.anomaly 소비, plant.event(WO_CREATED) 발행" "Kafka, JSON"
        assetSvc -> oracle "ASSET 스키마" "JDBC"
        sheSvc -> kafka "plant.gas.raw·she.ppe.violation 소비, she.gas.alarm·plant.event 발행" "Kafka, JSON"
        sheSvc -> oracle "SHE 스키마" "JDBC"
        sheSvc -> aiRag "PTW 위험성평가 초안 /api/ai/rag/ptw-risk" "HTTP"
        sheSvc -> camunda "ptw-process 인스턴스·잡 워커·메시지 상관 (선택)" "Zeebe gRPC :26500"
        sheSvc -> processSim "MOC SETPOINT 승인 시 설정값 반영 (시연 전용)" "HTTP"
        batchSvc -> productionSvc "KPI 집계" "HTTP"
        batchSvc -> assetSvc "KPI 집계" "HTTP"
        batchSvc -> sheSvc "KPI 집계" "HTTP"
        batchSvc -> oracle "BATCH 스키마" "JDBC"

        aiAnomaly -> kafka "plant.tag.raw 소비, asset.anomaly 발행" "Kafka (aiokafka), JSON"
        aiSoftsensor -> kafka "plant.tag.raw 소비, prod.softsensor 발행" "Kafka (aiokafka), JSON"
        aiEnergy -> historianSvc "가열로 시계열 조회" "HTTP"
        aiEnergy -> processSim "현재 상태 조회" "HTTP"
        aiRag -> oracle "RAG.DOC_CHUNK 벡터 검색 (COSINE)" "oracledb Thin"
        aiRag -> ollama "생성·임베딩" "HTTP :11434"
        aiRag -> githubModels "선택 프로바이더 (LLM_PROVIDER=github)" "HTTPS"
        aiAnomaly -> mlflow "학습 기록·모델 등록" "HTTP :5000"
        aiSoftsensor -> mlflow "학습 기록·모델 등록" "HTTP :5000"
        aiEnergy -> mlflow "학습 기록·모델 등록" "HTTP :5000"
        airflow -> aiAnomaly "주간 재학습 /train" "HTTP"
        airflow -> aiSoftsensor "주간 재학습 /train" "HTTP"
        airflow -> aiEnergy "주간 재학습 /train" "HTTP"

        prometheus -> apiGateway "메트릭 스크레이프 (job spring: 게이트웨이·도메인 서비스 6종)" "HTTP /actuator/prometheus"
        prometheus -> aiAnomaly "메트릭 스크레이프 (job python: process-sim·AI 5종)" "HTTP /metrics"
        prometheus -> edgeCollector "메트릭 스크레이프 (job edge)" "HTTP /metrics"
        apiGateway -> otelCollector "트레이스" "OTLP gRPC :4317"
        otelCollector -> tempo "트레이스 전달" "OTLP"
        grafana -> prometheus "메트릭 조회" "PromQL"
        grafana -> loki "로그 조회" "LogQL"
        grafana -> tempo "트레이스 조회" "TraceQL"

        deploymentEnvironment "Local-DockerCompose" {
            deploymentNode "개발자 PC" "시연·파일럿 준비 환경" "Windows 11, Docker Desktop" {
                deploymentNode "profile: core (약 8 GB)" "" "docker compose --profile core" {
                    containerInstance processSim
                    containerInstance plantSimOpcua
                    containerInstance edgeCollector
                    containerInstance hivemq
                    containerInstance hivemqEdge
                    containerInstance kafka
                    containerInstance schemaRegistry
                    containerInstance kafkaConnect
                    containerInstance oracle
                    containerInstance timescale
                    containerInstance keycloak
                    containerInstance apiGateway
                    containerInstance historianSvc
                    containerInstance productionSvc
                    containerInstance assetSvc
                    containerInstance sheSvc
                    containerInstance batchSvc
                    containerInstance consoleWeb
                    containerInstance twinWeb
                    containerInstance sheMobile
                }
                deploymentNode "profile: ai (+4 GB)" "" "docker compose --profile ai" {
                    containerInstance aiAnomaly
                    containerInstance aiSoftsensor
                    containerInstance aiEnergy
                    containerInstance aiRag
                    containerInstance aiVision
                    containerInstance ollama
                    containerInstance mlflow
                    containerInstance airflow
                }
                deploymentNode "profile: workflow (+2~3 GB)" "" "docker compose --profile workflow" {
                    containerInstance camunda
                }
                deploymentNode "profile: scada (+1.5 GB)" "" "docker compose --profile scada" {
                    containerInstance ignition
                    containerInstance nodeRed
                }
                deploymentNode "profile: ops (+1.5 GB)" "" "docker compose --profile ops" {
                    containerInstance otelCollector
                    containerInstance prometheus
                    containerInstance loki
                    containerInstance tempo
                    containerInstance grafana
                }
            }
        }
    }

    views {
        systemContext plantax "SystemContext" "PlantAX 시스템 컨텍스트" {
            include *
            autolayout lr
        }

        container plantax "Containers" "전체 컨테이너 — Purdue 레벨 / IEC 62443 영역별 그룹" {
            include *
            exclude "otelCollector -> *" "grafana -> *" "prometheus -> *"
            autolayout lr 300 100
        }

        container plantax "OT-IT-DataPath" "OT → IT 데이터 경로 (M1)" {
            include processSim plantSimOpcua edgeCollector hivemqEdge ignition hivemq kafkaConnect kafka schemaRegistry historianSvc timescale aiAnomaly aiSoftsensor aiVision
            autolayout lr
        }

        container plantax "SHE-PTW" "작업허가·가스·PPE 흐름" {
            include maintainer safetyManager permitAuthority sheMobile consoleWeb apiGateway keycloak sheSvc camunda aiRag ollama oracle kafka processSim
            autolayout lr
        }

        container plantax "AI-MLOps" "AI 서비스와 MLOps" {
            include aiAnomaly aiSoftsensor aiEnergy aiRag aiVision ollama mlflow airflow kafka historianSvc oracle githubModels
            autolayout lr
        }

        deployment plantax "Local-DockerCompose" "DockerCompose" "Docker Compose 프로필별 배치 (interface-spec §1)" {
            include *
            autolayout lr
        }

        styles {
            element "Element" {
                fontSize 22
            }
            element "Person" {
                shape Person
                background #08427b
                color #ffffff
            }
            element "Software System" {
                background #1168bd
                color #ffffff
            }
            element "External" {
                background #8c8c8c
                color #ffffff
            }
            element "Container" {
                background #438dd5
                color #ffffff
            }
            element "OT" {
                background #b85c00
                color #ffffff
            }
            element "Broker" {
                shape Pipe
                background #6a3d9a
                color #ffffff
            }
            element "Service" {
                background #2e7d32
                color #ffffff
            }
            element "AI" {
                shape Hexagon
                background #00838f
                color #ffffff
            }
            element "Database" {
                shape Cylinder
                background #455a64
                color #ffffff
            }
            element "UI" {
                shape WebBrowser
                background #1565c0
                color #ffffff
            }
            element "Mobile" {
                shape MobileDevicePortrait
                background #1565c0
                color #ffffff
            }
            element "Ops" {
                background #757575
                color #ffffff
            }
            element "Group" {
                color #b71c1c
                strokeWidth 3
            }
            relationship "Relationship" {
                fontSize 18
                routing Orthogonal
            }
        }
    }

}
