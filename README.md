# Network Health Dashboard

A React + Vite dashboard that shows host availability and open problems from a **Zabbix 8.0** monitoring server.

- **Backend:** Zabbix 8.0, run with Docker from `backend/`.
- **Frontend:** React dashboard in `src/`, which calls the Zabbix JSON-RPC API through a Vite dev proxy.

## Folder layout

```
backend/   Zabbix Docker setup (official images, no Zabbix source code)
src/       React frontend
```

## Quick start

1. Start the Zabbix backend. See [backend/README.md](backend/README.md).
2. Install and run the frontend:

   ```sh
   npm install
   npm run dev
   ```

3. Open the dashboard URL shown by Vite and log in with your Zabbix username and password.

The dev proxy forwards `/zbx` to `http://localhost:8080`, the Zabbix web port from `backend/.env`.
