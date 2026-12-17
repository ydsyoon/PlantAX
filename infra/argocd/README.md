# k3s 배포 (Helm + Argo CD)

```powershell
k3d cluster create plantax --agents 2 -p "80:80@loadbalancer"
kubectl create namespace argocd
kubectl apply -n argocd --server-side -f https://raw.githubusercontent.com/argoproj/argo-cd/v3.6.7/manifests/install.yaml
kubectl apply -f infra/argocd/plantax-app.yaml
```

- `plantax-app.yaml`의 `repoURL`을 실제 저장소로 바꾼다. 이미지는 CI가 `ghcr.io/<owner>/plantax/<서비스>:<태그>`로 푸시한다(`global.imageRegistry`, `global.imageTag`).
- 차트는 `infra/helm/plantax`. 워크로드는 `values.yaml`의 `workloads` 맵 하나로 정의하고, 계층 라벨 `plantax.io/tier`(ot/app/ai/web/infra)를 붙인다.
- 차트는 애플리케이션 계층과 HiveMQ·TimescaleDB·Oracle·Keycloak만 배포한다. Kafka/Schema Registry/Connect는 Confluent for Kubernetes(CFK), Camunda는 공식 Helm 차트, MLflow·Ollama·Ignition·HiveMQ Edge는 별도 설치를 전제로 서비스명(`kafka:9092`, `mlflow:5000` 등)으로 연결한다.
- `NetworkPolicy`는 OT 파드(`plantax.io/tier: ot`)의 수신을 같은 영역, 허가된 IT 클라이언트의 process-sim REST(:8100), `monitoring` 네임스페이스로만 열고, 송신은 같은 영역과 DMZ 브로커(hivemq:1883)로만 연다.
