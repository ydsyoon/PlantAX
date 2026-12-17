#!/bin/sh
set -eu

json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

case "$(printf '%s' "${AUTH_ENABLED:-true}" | tr '[:upper:]' '[:lower:]')" in
  false|0|no|off) auth_enabled=false ;;
  *) auth_enabled=true ;;
esac

cat > /usr/share/nginx/html/config.js <<CONFIG
window.__PLANTAX_CONFIG__ = {
  apiBaseUrl: "$(json_escape "${API_BASE_URL:-}")",
  wsUrl: "$(json_escape "${WS_URL:-}")",
  authEnabled: ${auth_enabled},
  oidc: { authority: "$(json_escape "${OIDC_AUTHORITY:-}")", clientId: "$(json_escape "${OIDC_CLIENT_ID:-plantax-web}")" },
  links: {
    grafana: "$(json_escape "${GRAFANA_URL:-}")",
    camunda: "$(json_escape "${CAMUNDA_URL:-}")",
    ignition: "$(json_escape "${IGNITION_URL:-}")",
    twin: "$(json_escape "${TWIN_URL:-}")",
    mobile: "$(json_escape "${MOBILE_URL:-}")"
  }
};
CONFIG
echo "plantax: rendered /config.js (api=${API_BASE_URL:-same-origin}, auth=${auth_enabled})"
