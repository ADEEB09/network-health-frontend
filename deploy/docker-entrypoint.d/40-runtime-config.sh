#!/bin/sh
# Writes /config.js from environment variables, so one image works for every deployment.
set -eu

# JSON-escape a string value (backslashes, quotes, and "<" so it can never close a tag).
esc() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/</\\u003c/g'; }

case "${ENABLE_DEMO:-false}" in
  true|1|yes) demo=true ;;
  *) demo=false ;;
esac

case "${REFRESH_SECONDS:-30}" in
  ''|*[!0-9]*) refresh=30 ;;
  *) refresh="$REFRESH_SECONDS" ;;
esac

cat > /usr/share/nginx/html/config.js <<EOF
// Generated at container start. Edit the environment, not this file.
window.__NH_CONFIG__ = {
  appName: "$(esc "${APP_NAME:-Network Health}")",
  enableDemo: $demo,
  refreshSeconds: $refresh
}
EOF

echo "Network Health: demo=$demo refresh=${refresh}s api=${ZABBIX_API_URL}"
