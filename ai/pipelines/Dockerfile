FROM apache/airflow:3.4.1-python3.14

ENV AIRFLOW__CORE__LOAD_EXAMPLES=False \
    AIRFLOW__CORE__DAGS_FOLDER=/opt/airflow/dags \
    AIRFLOW__CORE__SIMPLE_AUTH_MANAGER_ALL_ADMINS=True \
    AIRFLOW__DAG_PROCESSOR__REFRESH_INTERVAL=30 \
    MLFLOW_TRACKING_URI=http://mlflow:5000 \
    HISTORIAN_URL=http://historian-svc:8084 \
    PLANTAX_ANOMALY_URL=http://ai-anomaly:8201 \
    PLANTAX_SOFTSENSOR_URL=http://ai-softsensor:8202 \
    PLANTAX_ENERGY_URL=http://ai-energy:8203

COPY --chown=airflow:root pipelines/dags /opt/airflow/dags

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=5 \
  CMD curl -fsS http://localhost:8080/api/v2/monitor/health || exit 1

CMD ["standalone"]
