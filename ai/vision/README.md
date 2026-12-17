# ai-vision — PPE 비전 서비스 (:8205)

CCTV 프레임에서 작업자를 찾고 안전모·안전조끼 착용과 출입 제한 구역 침입을 판정해, 위반이면 MQTT로 이벤트를 발행하고 스냅샷을 남기는 서비스다. 계약은 [interface-spec §5, §6.6, §8.5](../../docs/architecture/interface-spec.md)를 따른다.

## 처리 흐름

```
이미지 ─▶ YOLO26n 사람 탐지 ─▶ 머리/몸통 영역 PPE 판정 ─▶ 제한구역(발 위치) 판정 ─▶ 위반 이벤트
          (Ultralytics 8.4,       (PPE_WEIGHTS 있으면 파인튜닝      (카메라별 다각형)        ├ MQTT plantax/vision/ppe/{cameraId} QoS 1
           yolo26n.pt, CPU)        YOLO, 없으면 HSV 색상 휴리스틱)                          ├ 스냅샷 JPEG(바운딩박스 오버레이)
                                                                                           └ 최근 이벤트 목록
```

- MQTT 페이로드는 §6.6 그대로다: `{"eventId","ts","cameraId","zone","violation":"NO_HELMET|NO_VEST|RESTRICTED_ZONE","confidence","bbox":[x,y,w,h],"snapshotUrl":"/api/ai/vision/snapshots/{eventId}.jpg","modelVersion":"ppe-yolo26n@1"}`. HiveMQ → Kafka Connect(`she.ppe.violation`) → she-svc로 이어진다.
- 브로커가 꺼져 있어도 서비스는 계속 동작한다. paho-mqtt 2.2가 백그라운드에서 재연결하고, 미연결 중 이벤트는 로컬 목록과 스냅샷에만 남는다(`published:false`).
- 카메라: `CAM-01` P-101 정비구역, `CAM-02` H-101 가열로 전면, `CAM-03` C-101 맨홀 구역(제한구역 다각형은 `plantax_vision/cameras.py`).

## 합성 CCTV 프레임과 그 한계 (중요)

실제 현장 영상을 쓸 수 없어서 `plantax_vision/synthetic.py`가 OpenCV 도형으로 플랜트 장면(파이프랙, 펌프·가열로·증류탑, 노란/검정 제한구역 표시)과 단순화한 작업자(안전모/머리카락, 형광 조끼/작업복)를 **결정적으로**(카메라·시나리오별 고정 시드) 그리고, 사람 박스와 정답 라벨을 메타데이터로 함께 만든다.

- 시나리오: `COMPLIANT`, `NO_HELMET`, `NO_VEST`, `RESTRICTED_ZONE`(명세의 `NO_HELMET|COMPLIANT` + 확장 2종).
- **YOLO26n은 이런 도식적인 인물을 사람으로 탐지하지 못한다**(실측: 12개 합성 프레임 모두 0건). 그래서 `simulate`는 탐지 결과에 없는 사람을 합성 메타데이터 박스로 채운다. 응답의 `personSource`(`yolo26n` / `synthetic-metadata` / `mixed`)와 `personCounts`가 어느 쪽 박스를 썼는지 그대로 보여 주며, 스냅샷에도 `person (meta)`로 표시한다.
- 즉 시연에서 검증되는 것은 **PPE 판정·이벤트·MQTT·스냅샷 파이프라인**이고, 사람 탐지 성능은 실제 사진을 `detect`에 올려야 확인된다.
- 샘플 이미지 확인: `GET /api/ai/vision/samples/{cameraId}/{scenario}.jpg`, 파일로 만들기: `python -m plantax_vision.synthetic --out data/samples`(JPEG + 정답 JSON).

## API

| 메서드 | 경로 | 설명 |
|---|---|---|
| POST | `/api/ai/vision/detect` | multipart `image`(선택 `cameraId` 폼 필드 → 제한구역 판정) → `{"detections":[{"cls","confidence","bbox","personIndex","source"}],"violations":[{"violation","confidence","bbox","personIndex"}],...}`. 발행하지 않는 분석 전용. 모델이 없으면 503 `DETECTOR_UNAVAILABLE` |
| POST | `/api/ai/vision/simulate` | `{"cameraId":"CAM-01","zone":"P-101 정비구역","scenario":"NO_HELMET"}` → 합성 프레임 추론, 위반마다 MQTT 발행·스냅샷 저장, `{"violations":[이벤트...],"detections","personSource","groundTruth",...}` |
| GET | `/api/ai/vision/events?limit=50` | 최근 이벤트(최신순, §6.6 + `published`) |
| GET | `/api/ai/vision/snapshots/{eventId}.jpg` | 스냅샷(UUID 형식만 허용) |
| GET | `/api/ai/vision/status` | 탐지기·PPE 분류기·MQTT 연결·카메라별 이벤트 수 |
| GET | `/health`, `/metrics` | `{"status":"UP"}`, Prometheus(`plantax_vision_*`) |

`cls` 값은 `person`, `helmet`/`no_helmet`(머리 영역 박스), `vest`/`no_vest`(몸통 영역 박스)다.

## 환경 변수

| 이름 | 기본값 | 설명 |
|---|---|---|
| `MQTT_HOST` / `MQTT_PORT` / `MQTT_ENABLED` | `hivemq` / `1883` / `true` | |
| `YOLO_WEIGHTS` | `data/models/yolo26n.pt` (이미지: `/opt/models/yolo26n.pt`) | 없으면 Ultralytics가 첫 사용 때 내려받는다. 이미지는 빌드 시 미리 받아 둔다 |
| `PERSON_CONFIDENCE` | `0.35` | 사람 탐지 임계값 |
| `PPE_WEIGHTS` | - | 파인튜닝 가중치(클래스 `person, helmet, no_helmet, vest, no_vest`). 지정하면 `modelVersion`이 `ppe-yolo26n-ft@1` |
| `HELMET_RATIO` / `VEST_RATIO` | `0.18` / `0.15` | HSV 휴리스틱 임계값 |
| `SNAPSHOT_DIR` / `MAX_EVENTS` | `data/snapshots` / `500` | 오래된 이벤트가 밀려나면 스냅샷도 지운다 |

## MLOps: 라벨링과 파인튜닝 (문서화된 경로, 테스트에서는 실행하지 않음)

1. Label Studio에 `labeling/label-studio-config.xml`로 프로젝트를 만들고, CCTV 프레임에 `person/helmet/no_helmet/vest/no_vest` 박스를 그린다(장면·카메라 선택, 메모 포함).
2. YOLO 형식으로 내보내 `data/ppe-dataset/images|labels/{train,val,test}`에 둔다(`training/ppe-dataset.yaml`).
3. `python training/train_ppe.py --epochs 50 --device cpu --mlflow` — YOLO26n에서 시작해 학습하고, 검증 mAP50이 `--min-map50`(기본 0.6) 이상일 때만 승격 가능(종료 코드 0)으로 표시하고 MLflow `plantax-ppe-vision` 실험에 지표·가중치를 남긴다.
4. 승인된 `best.pt`를 `PPE_WEIGHTS`로 지정해 배포한다. 파인튜닝 모델이 근거를 못 찾은 속성은 HSV 휴리스틱으로 보완한다.

## 실행·테스트

```bash
cd ai/vision
py -3.14 -m venv .venv
.venv/Scripts/pip install torch==2.15.0 torchvision==0.29.2 --index-url https://download.pytorch.org/whl/cpu
.venv/Scripts/pip install -e ".[test]"
.venv/Scripts/pip uninstall -y opencv-python && .venv/Scripts/pip install --no-deps --force-reinstall opencv-python-headless==5.1.0.95
MQTT_ENABLED=false .venv/Scripts/python -m plantax_vision
.venv/Scripts/python -m pytest -q

# 실제 브로커 연동 테스트
docker run -d --name vision-mqtt -p 11883:1883 hivemq/hivemq4:4.58.0
MQTT_TEST_HOST=localhost MQTT_TEST_PORT=11883 .venv/Scripts/python -m pytest -q tests/test_mqtt.py

# 이미지 (빌드 컨텍스트 = ai/, CPU 전용 torch, yolo26n.pt 사전 다운로드)
docker build -f ai/vision/Dockerfile -t plantax/ai-vision:dev ai
```

Ultralytics는 `opencv-python`에 의존하지만 컨테이너에는 GUI 라이브러리가 없으므로 설치 후 `opencv-python-headless`로 바꾼다. 한계와 사용 원칙은 [MODEL_CARD.md](MODEL_CARD.md)를 본다.
