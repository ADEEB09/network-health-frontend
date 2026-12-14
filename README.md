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

### Monitor self-check

If the monitoring server itself loses its network, every device stops answering its pings at
once. To avoid a false "Unreachable" alert for each one, provisioning adds a host
"Network Health monitor" that pings a few key devices every 30 seconds. When none of them
answer, Zabbix raises one problem, "Monitor server cannot reach the network", and holds back
the device "unreachable" alerts until it clears.

By default it pings up to three of your `core`, `router`, `firewall` and `switch` devices.
To choose them yourself, add `"monitor": { "checkIps": ["10.10.0.1", "10.10.0.2"] }`. Pick at
least two different devices: if the only one fails, you get the monitor alert instead of
that device's own alert.

### Software discovery (Services tab)

Add a `services` section to `deploy/network.json` and run the provisioning again. Each scan of
a site then also tries a list of common ports on every machine: SSH, web (80, 443, 8080, 8443),
databases (PostgreSQL, MySQL, SQL Server, Redis, MongoDB), mail, DNS, LDAP, FTP and printers.
Every open port it finds gets a service check on that machine:

- checked every minute: up or down, and how long it took to answer;
- a High problem, "*name* is down (port N)", after three failed checks in a row, so it shows
  on the dashboard and in email alerts like any other problem;
- listed on the dashboard's **Services** tab, grouped by machine.

Nothing is listed by hand: new software shows up after the next scan. In `services.ports`,
give your own software a name (`"443": "HRMS"`) or add ports the default list lacks
(`"4000": { "name": "Order API", "check": "http" }`). Names apply to that port on every
machine. Checks: `tcp` (the port accepts a connection, used for HTTPS too), `http` (an HTTP
server answers) or `ssh` (an SSH banner). File sharing (445) and Remote Desktop (3389) are
not in the default list, since every PC has them and PCs switched off at night would raise
problems; add them for servers that need them.

The checks are plain connections, as a user's browser or SSH client would make, so they show
up as short connections in the target's logs (for example, sshd or PostgreSQL logging a
closed connection once a minute). If software is removed for good, its check keeps
reporting it down: unlink the "Network Health service N" template from that host in Zabbix.

### Email alerts

Add an `alerts` section to `deploy/network.json` (see `deploy/network.example.json`) and run
the provisioning again. Zabbix then emails the recipients when a device goes down (severity
High and above by default) and again when it recovers. Zabbix sends the mail itself, so
alerts go out even when nobody has the dashboard open.

Keep the SMTP password out of the file: write `"password": "env:SMTP_PASSWORD"` and set that
variable when you run the script. For Gmail, create an
[App Password](https://myaccount.google.com/apppasswords) (needs 2-step verification) and use
it, not the account password. To check the mail settings, open Zabbix > Alerts > Media types >
"Network Health Email" > Test.

## Office server: Zabbix + dashboard

For a server that has no Zabbix yet. `deploy/office/` runs everything in one stack:

| Part | Who reaches it |
|---|---|
| Dashboard, port 8090 | Everyone on the office network. **Read-only, no login.** |
| Zabbix web UI / API | **Nobody on the network.** Bound to the server's `127.0.0.1:8081`, for the admin. |
| Zabbix server, port 10051 | Zabbix agents on other servers (open it only if you use agents). |
| PostgreSQL | Zabbix only (internal network, no route out). |

The dashboard signs in to Zabbix itself with a read-only API token, so employees never see a
login and can't change anything. Two layers enforce that: the token's Zabbix role allows only
read API methods, and the dashboard's proxy (`deploy/nginx/zbx.js`) refuses every other call
before it reaches Zabbix. The token stays on the server; browsers never receive it.

### First install (Ubuntu)

```sh
# 1. Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER        # log out and back in

# 2. The app
git clone <repo-url> network-health && cd network-health/deploy/office
cp .env.example .env
#    set POSTGRES_PASSWORD (e.g. openssl rand -base64 24)

# 3. Start Zabbix (first start creates the database, about a minute)
docker compose up -d zabbix-web zabbix-agent
```

4. **Change the default Zabbix password.** From your laptop open a tunnel:
   `ssh -L 8081:127.0.0.1:8081 <user>@<server>`, browse to http://localhost:8081, sign in
   as `Admin` / `zabbix`, then *User settings > Profile > Change password*. Put the new
   password in `.env` as `ZABBIX_ADMIN_PASSWORD` (used only by the admin scripts below).

5. **Create the read-only account and token:**

   ```sh
   docker compose run --rm tools node scripts/zabbix-viewer.mjs
   ```

   Copy the printed `ZABBIX_API_TOKEN=...` line into `.env`. It is shown only once (run
   again with `--rotate-token` to make a new one).

6. **Start the dashboard:**

   ```sh
   docker compose up -d --build
   ```

   Employees open `http://<server>:8090`. Without a token the dashboard refuses to start
   rather than show a login page.

7. **Add the office network.** Describe it in `deploy/network.json` (see
   [Monitoring the company network](#monitoring-the-company-network)), then:

   ```sh
   docker compose run --rm tools node scripts/zabbix-provision.mjs deploy/network.json --dry-run
   docker compose run --rm tools node scripts/zabbix-provision.mjs deploy/network.json
   ```

   Provisioning also grants the dashboard read access to any host groups it creates.

### Day to day

- Update: `git pull && docker compose up -d --build` (from `deploy/office`). This updates
  the dashboard only; Zabbix stays on the version fixed by `ZABBIX_TAG` in `.env`.
- Upgrade Zabbix: take a backup (below), set `ZABBIX_TAG` to the new tag (e.g.
  `alpine-8.0.1`, see Docker Hub `zabbix/zabbix-server-pgsql`), then `docker compose up -d`.
  The server upgrades the database on its first start; check `docker compose logs zabbix-server`.
  Stay within 8.0.x unless you have read the Zabbix upgrade notes for the next major version.
- Logs: `docker compose logs -f web` or `zabbix-server`.
- Backup: the database lives in the `network-health-office_pgdata` volume, e.g.
  `docker compose exec postgres pg_dump -U zabbix zabbix | gzip > zabbix-$(date +%F).sql.gz`.
- Firewall: allow 8090 (dashboard) from the office LAN, 10051 only if agents report in.
  Leave 8081 closed; it only listens on loopback anyway.
- HTTPS: as below, put the dashboard behind the company reverse proxy if you have one.

## Production deployment (existing Zabbix)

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
| `ZABBIX_API_TOKEN`| (empty)          | Read-only token from `scripts/zabbix-viewer.mjs`. When set: no login screen, read calls only. |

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
- Only `POST /zbx` reaches Zabbix, and only for the read methods the dashboard uses (plus
  sign-in/out in login mode); single calls only, no credentials in the body. The browser
  never learns the Zabbix address, and cookies are stripped in both directions.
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
