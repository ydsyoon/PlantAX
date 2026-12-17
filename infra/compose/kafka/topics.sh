#!/usr/bin/env bash
set -euo pipefail
BOOTSTRAP=${KAFKA_BOOTSTRAP:-kafka:9092}
TOPICS="plant.tag.raw plant.gas.raw she.ppe.violation plant.tag.1m asset.anomaly she.gas.alarm prod.softsensor plant.event"
for topic in $TOPICS; do
  kafka-topics --bootstrap-server "$BOOTSTRAP" --create --if-not-exists \
    --topic "$topic" --partitions 3 --replication-factor 1 \
    --config retention.ms=604800000
done
kafka-topics --bootstrap-server "$BOOTSTRAP" --list
