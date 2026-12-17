#!/bin/sh
set -eu

CONFIG_TARGET="${PLANTAX_CONFIG_TARGET:-/usr/share/nginx/html/config.js}"

json_string() {
  printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
}

json_bool() {
  case "$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]')" in
    true|1|yes|on) printf 'true' ;;
    *) printf 'false' ;;
  esac
}

json_roles() {
  printf '['
  first=1
  for role in $(printf '%s' "$1" | tr ',' ' '); do
    if [ "$first" -eq 0 ]; then printf ','; fi
    json_string "$role"
    first=0
  done
  printf ']'
}

cat > "$CONFIG_TARGET" <<CONFIG
window.__PLANTAX_CONFIG__ = {
  apiBaseUrl: $(json_string "${PLANTAX_API_BASE_URL:-http://localhost:8080}"),
  wsUrl: $(json_string "${PLANTAX_WS_URL:-ws://localhost:8080/ws}"),
  authEnabled: $(json_bool "${PLANTAX_AUTH_ENABLED:-true}"),
  mock: $(json_bool "${PLANTAX_MOCK:-false}"),
  devRoles: $(json_roles "${PLANTAX_DEV_ROLES:-PERMIT_AUTHORITY}"),
  oidc: {
    authority: $(json_string "${PLANTAX_OIDC_AUTHORITY:-http://localhost:8180/realms/plantax}"),
    clientId: $(json_string "${PLANTAX_OIDC_CLIENT_ID:-plantax-web}")
  },
  links: {
    console: $(json_string "${PLANTAX_LINK_CONSOLE:-http://localhost:3000}"),
    grafana: $(json_string "${PLANTAX_LINK_GRAFANA:-http://localhost:3300}"),
    camunda: $(json_string "${PLANTAX_LINK_CAMUNDA:-http://localhost:8090}"),
    ignition: $(json_string "${PLANTAX_LINK_IGNITION:-http://localhost:8088}"),
    twin: $(json_string "${PLANTAX_LINK_TWIN:-http://localhost:3001}"),
    mobile: $(json_string "${PLANTAX_LINK_MOBILE:-http://localhost:3002}")
  }
};
CONFIG

echo "plantax: rendered $CONFIG_TARGET"
