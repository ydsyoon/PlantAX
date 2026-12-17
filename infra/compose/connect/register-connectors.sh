#!/bin/sh
set -e
CONNECT_URL=${CONNECT_URL:-http://connect:8083}
for file in /init/mqtt-*.json; do
  name=$(basename "$file" .json)
  echo "upsert $name"
  curl -sf -X PUT -H 'Content-Type: application/json' --data @"$file" "$CONNECT_URL/connectors/$name/config" >/dev/null
done
sleep 5
for file in /init/mqtt-*.json; do
  name=$(basename "$file" .json)
  curl -s "$CONNECT_URL/connectors/$name/status"
  echo
done
