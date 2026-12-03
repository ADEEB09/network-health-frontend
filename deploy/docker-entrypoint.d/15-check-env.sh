#!/bin/sh
# Fail fast, with a clear message, if the container doesn't know where Zabbix is.
set -eu

if [ -z "${ZABBIX_API_URL:-}" ]; then
  echo "ERROR: ZABBIX_API_URL is not set." >&2
  echo "       Example: ZABBIX_API_URL=http://zabbix.internal:8080/api_jsonrpc.php" >&2
  exit 1
fi

case "$ZABBIX_API_URL" in
  http://*|https://*) ;;
  *)
    echo "ERROR: ZABBIX_API_URL must start with http:// or https:// (got: $ZABBIX_API_URL)" >&2
    exit 1
    ;;
esac
