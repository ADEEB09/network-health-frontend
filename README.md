# Network Health Dashboard

A React + Vite dashboard that shows host availability, open problems and live performance
from a **Zabbix 8.0** monitoring server. People sign in with their own Zabbix accounts.

- **Frontend:** React app in `src/`. It calls the Zabbix JSON-RPC API at `/zbx` on its own
  origin, which is forwarded to Zabbix (by Vite in development, by nginx in production).
- **Production:** one Docker container (`Dockerfile`, `deploy/`). nginx serves the app and
  proxies `/zbx`.
- **Zabbix lab (optional):** `backend/` runs a local Zabbix with Docker for development.

## Folder layout

```
src/       React frontend
public/    Static files (config.js holds runtime settings)
deploy/    Production: compose file, nginx config, container start-up scripts
backend/   Local Zabbix lab (official images, no Zabbix source code)
```

## Development

```sh
npm install
npm run dev
```

Demo mode (sample data) works with no server. For Live mode, the dev proxy forwards `/zbx`
to `http://localhost:8081`. To use another Zabbix, create `.env.local` with:

```
ZABBIX_URL=http://your-zabbix-host:port
```

## Monitoring the company network

The dashboard shows whatever Zabbix monitors. To bring every site, switch, router,
firewall, access point and server in, describe the network in `deploy/network.json` and run:

```sh
npm run provision -- deploy/network.json --dry-run
npm run provision -- deploy/network.json
```

It sets up auto-discovery per site, ping and SNMP monitoring, server auto-registration, and
the groups the dashboard uses for location and device type. Step-by-step rollout (firewall
ports, SNMP, remote-site proxies, agents): [docs/network-onboarding.md](docs/network-onboarding.md).

## Production deployment

Needs Docker with Compose on the server, and network access from that server to the Zabbix
web frontend (the one that serves `api_jsonrpc.php`).

```sh
cd deploy
cp .env.example .env      # set ZABBIX_API_URL (and NH_PORT if 8090 is taken)
docker compose up -d --build
```

Open `http://<server>:8090` and sign in with a Zabbix account.

### Settings (`deploy/.env`)

| Variable          | Default          | Meaning |
|-------------------|------------------|---------|
| `ZABBIX_API_URL`  | (required)       | Full URL of `api_jsonrpc.php`, as reached **from the container**. Zabbix published on the same server: `http://host.docker.internal:<port>/api_jsonrpc.php`. |
| `NH_PORT`         | `8090`           | Port the dashboard listens on, on the server. |
| `APP_NAME`        | `Network Health` | Product name in the tab, login screen and top bar. |
| `ENABLE_DEMO`     | `false`          | Show the sample-data Demo mode. |
| `REFRESH_SECONDS` | `30`             | Auto-refresh interval (10–600). |

Changing a setting needs only `docker compose up -d` (no rebuild). Updating the app after a
code change: `git pull && docker compose up -d --build`.

### HTTPS (strongly recommended)

Passwords are sent at sign-in, so serve the dashboard over HTTPS. The container speaks plain
HTTP on port 8080. Put it behind your company's existing reverse proxy or load balancer
(nginx, Apache, IIS, Traefik, F5…), which handles the certificate, and forward to
`http://<server>:8090`. Once HTTPS is the only way in, enable the `Strict-Transport-Security`
line in `deploy/nginx/security-headers.conf` and rebuild.

### Zabbix accounts

- Give people **their own** Zabbix users with the **User** role. The dashboard only reads
  data (hosts, problems, item history), so read access to the right host groups is enough.
- Change the default `Admin` password.
- Session length follows the user's Zabbix auto-logout setting. When a session ends, the
  dashboard returns to sign-in with a message.

### What the container does for security

- Runs nginx as a non-root user, with all Linux capabilities dropped.
- Only `POST /zbx` reaches Zabbix. The browser never learns the Zabbix address, and cookies
  are stripped in both directions.
- Strict Content-Security-Policy (scripts only from this site), clickjacking protection,
  `nosniff`, no referrer, and server version hidden.
- Per-client rate limit on API calls (20/s, bursts of 100).
- The session token is kept in `sessionStorage`: it survives a reload, and is gone when the
  tab closes.

### Operations

- Health check: `GET /healthz` returns `ok` (also used by Docker's `HEALTHCHECK`).
- Logs: `docker compose logs -f` (rotated at 10 MB × 3).
- Network-wide charts aggregate up to 30 hosts. They read hourly trends for the 24h range,
  to keep requests light on large installations.
- Charts use these Zabbix item keys: `icmppingsec`, `icmppingloss` (ICMP Ping template),
  `net.if.in[…]`, `net.if.out[…]` (interface templates) and `system.cpu.util`. Hosts without
  them show "No data" for that chart.
