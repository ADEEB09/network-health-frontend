#!/bin/sh
# Chooses how the dashboard authenticates to Zabbix and writes the matching nginx snippets.
#
#   ZABBIX_API_TOKEN set  -> server-auth mode: no login screen; nginx sends this read-only
#                            token with every API call and allows read methods only.
#   AUTH_MODE=server      -> server-auth mode is required: refuse to start without a token
#                            (so a missing token never falls back to an open login page).
#   otherwise             -> login mode: people sign in with their own Zabbix accounts.
set -eu

snippets=/etc/nginx/snippets
token="${ZABBIX_API_TOKEN:-}"

if [ -z "$token" ] && [ "${AUTH_MODE:-}" = "server" ]; then
  echo "ERROR: AUTH_MODE=server but ZABBIX_API_TOKEN is not set." >&2
  echo "       Create the read-only token with scripts/zabbix-viewer.mjs (see README," >&2
  echo "       'Office server: Zabbix + dashboard') and put it in the .env file." >&2
  exit 1
fi

if [ -n "$token" ]; then
  # Zabbix API tokens are 64 hex characters; anything else would break the nginx config.
  if ! printf '%s' "$token" | grep -Eq '^[0-9a-fA-F]{64}$'; then
    echo "ERROR: ZABBIX_API_TOKEN must be the 64-character token Zabbix generated." >&2
    exit 1
  fi
  echo 'set $nh_server_auth "1";' > "$snippets/zbx-mode.conf"
  echo "proxy_set_header Authorization \"Bearer $token\";" > "$snippets/zbx-auth.conf"
  chmod 600 "$snippets/zbx-auth.conf"
  echo "Network Health: server-auth mode (no login, read-only token)"
else
  echo 'set $nh_server_auth "0";' > "$snippets/zbx-mode.conf"
  : > "$snippets/zbx-auth.conf"
  echo "Network Health: login mode (users sign in with Zabbix accounts)"
fi
