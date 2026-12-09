#!/bin/sh
# Writes /config.js from environment variables, so one image works for every deployment.
set -eu

# JSON-escape a string value (backslashes, quotes, and "<" so it can never close a tag).
esc() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/</\\u003c/g'; }

case "${ENABLE_DEMO:-false}" in
  true|1|yes) demo=true ;;
  *) demo=false ;;
esac

# No login screen when nginx holds the read-only token (30-zbx-auth.sh). Demo stays off then:
# a kiosk-style dashboard should only ever show real data.
if [ -n "${ZABBIX_API_TOKEN:-}" ]; then
  server_auth=true
  demo=false
else
  server_auth=false
fi

case "${REFRESH_SECONDS:-30}" in
  ''|*[!0-9]*) refresh=30 ;;
  *) refresh="${REFRESH_SECONDS:-30}" ;;
esac

cat > /usr/share/nginx/html/config.js <<EOF
// Generated at container start. Edit the environment, not this file.
window.__NH_CONFIG__ = {
  appName: "$(esc "${APP_NAME:-Network Health}")",
  enableDemo: $demo,
  serverAuth: $server_auth,
  refreshSeconds: $refresh
}
EOF

echo "Network Health: demo=$demo serverAuth=$server_auth refresh=${refresh}s api=${ZABBIX_API_URL}"
