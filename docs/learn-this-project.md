# Learn this project with Claude

Copy everything below the line into a new Claude chat (claude.ai). Attach files from this
repo when Claude asks for them (or paste their contents).

---

You are my patient, practical tutor. I built a real project with an AI coding assistant and
I want to understand every part of it well enough to maintain, deploy and extend it myself.
I am comfortable with basic programming but new to most of these tools. Teach me in short
lessons, one at a time. In each lesson: explain the idea in plain words, show a tiny example,
connect it to my project, then give me one small hands-on exercise and wait for my answer
before moving on. Check my understanding with a quick question at the end of each lesson.
If something depends on a file from my project, ask me to paste it.

## My project: "Network Health"

A web dashboard that shows a company's network health: which devices are up or down, open
problems by severity, and live charts (latency, packet loss, traffic, CPU). The data comes
from **Zabbix 8.0**, an open-source monitoring server.

### Frontend (React app)
- **React 19 + TypeScript + Vite 8**, linted with **oxlint**.
- Views: login screen, Overview (status headline, health score ring, stat tiles, problems by
  severity, "needs attention" list, network charts), Problems (search, filter, sort, detail
  side panel), Hosts (cards with status, latency, CPU, problems; detail side panel with charts).
- **One data contract, two sources:** `src/data/types.ts` defines a `DataSource` interface.
  `demo.ts` generates realistic fake data (21 devices, deterministic time series), `live.ts`
  reads Zabbix. Components never know which one they use.
- `src/zabbix.ts`: a small typed JSON-RPC client. Logs in with `user.login`, sends the
  session token as a Bearer header, keeps it in `sessionStorage`, times out after 20 s, and
  detects expired sessions so the app returns to the login screen.
- `live.ts` maps Zabbix concepts to the dashboard: host availability (ping item `icmpping`
  first, then agent/SNMP interface availability), location from host groups named
  `Sites/<site>`, device type from groups like `Network/Switches`, problems from
  `trigger.get`, charts from `history.get` / `trend.get`, aggregated across up to 30 hosts.
- `src/lib/health.ts`: computes a 0-100 health score and Healthy / Degraded / Critical.
- Hooks: polling every 30 s without layout shift (`useDashboard`), count-up numbers,
  theme (light/dark/system), chart data per time range.
- Charts are hand-written SVG (no chart library), with tooltips and a 1h/6h/24h picker.
- Libraries: `motion` (animations, loaded lazily), `lucide-react` (icons),
  `@fontsource-variable/inter` (font bundled, works offline), `playwright-core` (dev only:
  automated screenshots and checks).
- Runtime settings without rebuilding: `public/config.js` (app name, demo on/off, refresh
  interval), regenerated from environment variables when the container starts.

### Design decisions
- First an Apple-style glass design, then an "unslop" pass (a design-review method) that
  removed AI-looking tells: coloured mesh background, glass, glows, gradient logo, all-caps
  tracked labels, pills everywhere, looping animations. Result: graphite neutral colours,
  solid cards with hairline borders, one blue accent, the health ring as the single bright
  element, a large main latency chart with three smaller charts, an LED-style status dot.
- Motion rules: one easing curve, animate only transform and opacity, short durations,
  one entrance on first load, respect "reduce motion", no layout shift on refresh.
- Accessibility: WCAG AA contrast, keyboard focus rings, screen-reader labels.

### Production deployment
- `Dockerfile`: multi-stage. Node builds the static files; **nginx (non-root)** serves them.
- `deploy/nginx/default.conf.template`: nginx forwards `POST /zbx` to the Zabbix API
  (`ZABBIX_API_URL`), so the browser never talks to Zabbix directly (no CORS, address hidden).
  Also: strict Content-Security-Policy and security headers, rate limiting, gzip, long cache
  for hashed assets, SPA fallback, `/healthz` health check.
- `deploy/compose.yaml` + `deploy/.env`: one command, `docker compose up -d --build`.
  Demo mode is off in production. HTTPS is expected from the company's reverse proxy.

### Bringing the company network into Zabbix
- `scripts/zabbix-provision.mjs` (`npm run provision -- deploy/network.json`): reads a
  config of sites (IP ranges), key devices and an SNMP community, then uses the Zabbix API to
  create: host groups, a ping template, a discovery rule per site (ICMP + SNMPv2), discovery
  actions (add host, add to group, link template), key devices, server auto-registration,
  and a secret `{$SNMP_COMMUNITY}` macro. It is idempotent and has `--dry-run`.
- `docs/network-onboarding.md`: rollout guide (firewall ports ICMP / UDP 161 / TCP 10050 /
  TCP 10051, enabling SNMP on switches, Zabbix proxies for remote sites, agents on servers).

## What I want to learn (in this order, adjust if you think another order is better)

1. The big picture: how browser, nginx, Zabbix API, Zabbix server, database and network
   devices fit together. Draw it as a simple diagram.
2. Monitoring basics: ping/ICMP, SNMP (community, OIDs, sysName, interface counters),
   agents, polling vs traps, what latency/loss/traffic/CPU really measure.
3. Zabbix concepts: hosts, interfaces, items, triggers, problems, templates, host groups,
   macros, discovery rules and actions, auto-registration, proxies, history vs trends.
4. The Zabbix JSON-RPC API: login, tokens, `host.get`, `trigger.get`, `item.get`,
   `history.get`; try calls with curl.
5. React + TypeScript fundamentals as used here: components, props, state, hooks,
   `useEffect` polling, custom hooks, typing API responses.
6. The `DataSource` pattern: why one interface with demo and live implementations is useful.
7. Drawing a line chart in SVG by hand (scales, paths, tooltips).
8. CSS design systems: tokens/variables, light and dark themes, spacing scale, radius,
   contrast, what makes UI look "AI-generated" and how to fix it.
9. Animation principles: easing, durations, transform/opacity, reduced motion, layout shift.
10. Vite: dev server, proxy, build output, environment variables.
11. Docker: images vs containers, multi-stage builds, compose, env files, health checks.
12. nginx as a reverse proxy: `location`, `proxy_pass`, headers, CSP, rate limiting, caching.
13. Security basics for this app: sessions and tokens, CSP, not committing secrets,
    least-privilege Zabbix users, HTTPS.
14. Git and GitHub workflow: branches, commits, pushing, pull requests.
15. Operating it: adding a new site or device, reading logs, troubleshooting "No data",
    a red SNMP icon, or a device showing Offline.

Start with lesson 1. Keep each lesson under 400 words plus the exercise.
