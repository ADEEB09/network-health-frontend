# Zabbix 8.0 backend (Docker)

This folder runs the Zabbix 8.0 monitoring backend with Docker Compose, using the official Zabbix images. No Zabbix source code is included here.

## Containers

| Service        | What it does                                                       |
|----------------|--------------------------------------------------------------------|
| `postgres`     | PostgreSQL 16 database that stores Zabbix configuration and history. |
| `zabbix-server`| The Zabbix server. Collects data, evaluates triggers, and serves the API. |
| `zabbix-web`   | The Zabbix web UI and JSON-RPC API (nginx + PHP).                 |
| `zabbix-agent` | Zabbix Agent 2. Lets the server monitor the Zabbix server host itself. |

## Setup

```sh
cp .env.example .env
# edit .env and set POSTGRES_PASSWORD to a real value
docker compose up -d
```

The first start creates the database schema and can take 1–2 minutes. Check progress with `docker compose ps`.

## Zabbix UI

- URL: http://localhost:8080 (change `ZABBIX_WEB_PORT` in `.env` if the port is taken)
- Default login: `Admin` / `zabbix`
- Change the password after the first login.

## Fix the agent interface (one-time)

The default "Zabbix server" host points its agent interface at 127.0.0.1, which does not reach the agent container in Docker.

1. Go to **Data collection → Hosts → Zabbix server**.
2. Open the **Agent interface**.
3. Set **Connect to** = **DNS** and **DNS name** = `zabbix-agent`.
4. Save.

## Stop and clean up

- Stop containers, keep data: `docker compose down`
- Stop and wipe all data (database volume included): `docker compose down -v`

## Licence

Zabbix is used unmodified under the GNU AGPLv3, through the official Docker images.
