// Demo data source: a realistic, self-contained network that needs no server and no login.
// Time series are pure functions of time, so history stays stable between refreshes while
// new points keep arriving, exactly like a real monitoring backend.

import type {
  DataSource,
  Host,
  HostKind,
  HostStatus,
  MetricKey,
  MetricSet,
  Point,
  Problem,
  RangeKey,
  Service,
  Severity,
  Snapshot,
} from './types'
import { CHART_POINTS, RANGE_MS } from './types'

interface HostDef {
  id: string
  name: string
  kind: HostKind
  ip: string
  group: string
  status: HostStatus
  /** Typical latency (ms), CPU (%) and traffic (Mbps) for this device. */
  latency: number
  cpu: number
  traffic: number
}

const HOSTS: HostDef[] = [
  { id: 'h01', name: 'core-sw-01', kind: 'core', ip: '10.0.0.1', group: 'Core', status: 'up', latency: 0.8, cpu: 34, traffic: 2400 },
  { id: 'h02', name: 'core-sw-02', kind: 'core', ip: '10.0.0.2', group: 'Core', status: 'up', latency: 0.9, cpu: 29, traffic: 2100 },
  { id: 'h03', name: 'fw-edge-01', kind: 'firewall', ip: '10.0.1.1', group: 'Perimeter', status: 'up', latency: 1.6, cpu: 58, traffic: 940 },
  { id: 'h04', name: 'fw-edge-02', kind: 'firewall', ip: '10.0.1.2', group: 'Perimeter', status: 'up', latency: 1.7, cpu: 91, traffic: 880 },
  { id: 'h05', name: 'rtr-wan-01', kind: 'router', ip: '10.0.2.1', group: 'WAN', status: 'up', latency: 12.4, cpu: 41, traffic: 620 },
  { id: 'h06', name: 'rtr-wan-02', kind: 'router', ip: '10.0.2.2', group: 'WAN', status: 'up', latency: 14.1, cpu: 37, traffic: 540 },
  { id: 'h07', name: 'acc-sw-1f-01', kind: 'access', ip: '10.1.1.11', group: 'Floor 1', status: 'up', latency: 1.2, cpu: 18, traffic: 310 },
  { id: 'h08', name: 'acc-sw-1f-02', kind: 'access', ip: '10.1.1.12', group: 'Floor 1', status: 'up', latency: 1.3, cpu: 21, traffic: 280 },
  { id: 'h09', name: 'acc-sw-2f-01', kind: 'access', ip: '10.1.2.11', group: 'Floor 2', status: 'up', latency: 1.4, cpu: 24, traffic: 350 },
  { id: 'h10', name: 'acc-sw-2f-02', kind: 'access', ip: '10.1.2.12', group: 'Floor 2', status: 'up', latency: 1.2, cpu: 17, traffic: 260 },
  { id: 'h11', name: 'acc-sw-3f-01', kind: 'access', ip: '10.1.3.11', group: 'Floor 3', status: 'up', latency: 1.5, cpu: 26, traffic: 300 },
  { id: 'h12', name: 'acc-sw-3f-02', kind: 'access', ip: '10.1.3.12', group: 'Floor 3', status: 'down', latency: 1.4, cpu: 20, traffic: 240 },
  { id: 'h13', name: 'srv-app-01', kind: 'server', ip: '10.2.0.21', group: 'Data center', status: 'up', latency: 0.6, cpu: 63, traffic: 410 },
  { id: 'h14', name: 'srv-app-02', kind: 'server', ip: '10.2.0.22', group: 'Data center', status: 'up', latency: 0.7, cpu: 55, traffic: 380 },
  { id: 'h15', name: 'srv-db-01', kind: 'server', ip: '10.2.0.31', group: 'Data center', status: 'up', latency: 0.5, cpu: 72, traffic: 520 },
  { id: 'h16', name: 'srv-files-01', kind: 'server', ip: '10.2.0.41', group: 'Data center', status: 'up', latency: 0.8, cpu: 22, traffic: 260 },
  { id: 'h17', name: 'srv-legacy-01', kind: 'server', ip: '10.2.0.90', group: 'Data center', status: 'unknown', latency: 0.9, cpu: 12, traffic: 40 },
  { id: 'h18', name: 'ap-lobby-01', kind: 'ap', ip: '10.3.0.11', group: 'Wi-Fi', status: 'up', latency: 3.8, cpu: 31, traffic: 140 },
  { id: 'h19', name: 'ap-lobby-02', kind: 'ap', ip: '10.3.0.12', group: 'Wi-Fi', status: 'up', latency: 4.2, cpu: 35, traffic: 160 },
  { id: 'h20', name: 'ap-floor2-03', kind: 'ap', ip: '10.3.0.23', group: 'Wi-Fi', status: 'up', latency: 9.6, cpu: 44, traffic: 120 },
  { id: 'h21', name: 'ap-warehouse-01', kind: 'ap', ip: '10.3.0.41', group: 'Wi-Fi', status: 'down', latency: 5.1, cpu: 28, traffic: 90 },
]

const MIN = 60_000
const HOUR = 60 * MIN

// Anchor problem start times to when the demo was opened, so durations look natural.
const T0 = Date.now()

interface ProblemDef {
  id: string
  hostId: string
  title: string
  severity: Severity
  ageMs: number
  acknowledged: boolean
}

const PROBLEMS: ProblemDef[] = [
  { id: 'p1', hostId: 'h12', title: 'Host unreachable: no ICMP response for 5 minutes', severity: 4, ageMs: 42 * MIN, acknowledged: true },
  { id: 'p2', hostId: 'h21', title: 'Access point offline', severity: 4, ageMs: 2 * HOUR + 13 * MIN, acknowledged: false },
  { id: 'p3', hostId: 'h04', title: 'High CPU utilisation (over 90% for 5 minutes)', severity: 3, ageMs: 18 * MIN, acknowledged: false },
  { id: 'p4', hostId: 'h01', title: 'Interface Te1/1/1: bandwidth usage over 85%', severity: 3, ageMs: 65 * MIN, acknowledged: false },
  { id: 'p5', hostId: 'h20', title: 'High ICMP response time (over 8 ms)', severity: 2, ageMs: 26 * MIN, acknowledged: false },
  { id: 'p6', hostId: 'h16', title: 'Disk space low: /data is 84% full', severity: 2, ageMs: 5 * HOUR + 4 * MIN, acknowledged: true },
  { id: 'p7', hostId: 'h05', title: 'Packet loss over 2% on WAN link', severity: 3, ageMs: 51 * MIN, acknowledged: false },
  { id: 'p8', hostId: 'h07', title: 'Configuration changed', severity: 1, ageMs: 9 * MIN, acknowledged: false },
  { id: 'p9', hostId: 'h17', title: 'Monitoring agent not responding', severity: 0, ageMs: 3 * HOUR + 40 * MIN, acknowledged: false },
]

// A problem that comes and goes on a 4-minute cycle, so the demo visibly reacts while you watch.
const TRANSIENT_CYCLE = 4 * MIN
const TRANSIENT_ACTIVE = 2 * MIN

// ---------------------------------------------------------------------------
// Deterministic noise

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967295 // 0..1
}

function seedOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Smooth value noise in [-1, 1]. */
function noise(seed: number, x: number): number {
  const i = Math.floor(x)
  const f = x - i
  const a = hash(seed + i) * 2 - 1
  const b = hash(seed + i + 1) * 2 - 1
  const s = f * f * (3 - 2 * f)
  return a + (b - a) * s
}

/** Office-hours shape in [0, 1]: quiet at night, busy mid-day. */
function daily(t: number): number {
  const hour = new Date(t).getHours() + new Date(t).getMinutes() / 60
  return 0.5 - 0.5 * Math.cos(((hour - 3) / 24) * Math.PI * 2)
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function valueAt(def: HostDef, metric: MetricKey, t: number): number {
  const s = seedOf(def.id + metric)
  const slow = noise(s, t / (40 * MIN))
  const fast = noise(s + 7, t / (4 * MIN))
  const d = daily(t)
  switch (metric) {
    case 'latency': {
      // Occasional short spikes make the line feel real.
      const spike = hash(s + Math.floor(t / (7 * MIN))) > 0.93 ? def.latency * 1.8 : 0
      return Math.max(0.2, def.latency * (1 + 0.25 * slow + 0.12 * fast + 0.2 * d) + spike)
    }
    case 'loss': {
      const burst = hash(s + Math.floor(t / (11 * MIN))) > 0.9 ? 1.5 + 2 * hash(s + Math.floor(t / MIN)) : 0
      const base = def.id === 'h05' ? 1.6 : 0.05
      return clamp(base + Math.max(0, 0.25 * fast) + burst, 0, 100)
    }
    case 'trafficIn':
      return Math.max(0, def.traffic * (0.35 + 0.55 * d) * (1 + 0.18 * slow + 0.08 * fast))
    case 'trafficOut':
      return Math.max(0, def.traffic * 0.62 * (0.35 + 0.55 * d) * (1 + 0.2 * noise(s + 3, t / (30 * MIN)) + 0.08 * fast))
    case 'cpu':
      return clamp(def.cpu + 12 * slow + 6 * fast + 10 * (d - 0.5), 1, 99)
  }
}

/** When a down host went down; it has no data after this. */
function downSince(def: HostDef): number | null {
  if (def.status !== 'down') return null
  const p = PROBLEMS.find((x) => x.hostId === def.id)
  return T0 - (p?.ageMs ?? 30 * MIN)
}

function series(defs: HostDef[], metric: MetricKey, range: RangeKey, now: number, mode: 'avg' | 'sum'): Point[] {
  const step = RANGE_MS[range] / CHART_POINTS
  const end = Math.floor(now / step) * step
  const points: Point[] = []
  for (let t = end - step * (CHART_POINTS - 1); t <= end; t += step) {
    let total = 0
    let count = 0
    for (const def of defs) {
      if (def.status === 'unknown') continue
      const gone = downSince(def)
      if (gone !== null && t >= gone) continue
      total += valueAt(def, metric, t)
      count++
    }
    if (count > 0) points.push({ t, v: mode === 'sum' ? total : total / count })
  }
  return points
}

const METRICS: MetricKey[] = ['latency', 'loss', 'trafficIn', 'trafficOut', 'cpu']

function latest(def: HostDef, metric: MetricKey, now: number): number | null {
  if (def.status !== 'up') return null
  return valueAt(def, metric, now)
}

// Software found on the demo machines: host id, name, port, typical response time (ms).
const SERVICES: [string, string, number, number][] = [
  ['h13', 'Web (HTTPS)', 443, 3.2],
  ['h13', 'SSH', 22, 1.1],
  ['h14', 'Web (HTTPS)', 443, 3.6],
  ['h14', 'SSH', 22, 1.2],
  ['h15', 'PostgreSQL', 5432, 0.9],
  ['h15', 'SSH', 22, 1.0],
  ['h16', 'File sharing', 445, 1.4],
  ['h17', 'Web', 80, 4.8],
  ['h12', 'SSH', 22, 1.3],
]

/** A demo service follows its machine: down when the machine is down. */
function demoServices(byId: Map<string, HostDef>, now: number): Service[] {
  return SERVICES.map(([hostId, name, port, ms]) => {
    const def = byId.get(hostId)!
    const up = def.status === 'up'
    return {
      id: `${hostId}:${port}`,
      hostId,
      hostName: def.name,
      ip: def.ip,
      name,
      port,
      status: def.status,
      responseMs: up ? ms * (0.85 + 0.3 * Math.abs(Math.sin(now / 90_000 + port))) : null,
      checkedAt: def.status === 'unknown' ? null : now - ((now / 1000 + port) % 60) * 1000,
    }
  })
}

// Simulated network delay keeps loading states honest in the demo.
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function createDemoSource(): DataSource {
  return {
    mode: 'demo',
    requiresLogin: false,
    async login() {},
    logout() {},

    async snapshot(): Promise<Snapshot> {
      await wait(450)
      const now = Date.now()
      const byId = new Map(HOSTS.map((h) => [h.id, h]))

      const problems: Problem[] = PROBLEMS.map((p) => ({
        id: p.id,
        hostId: p.hostId,
        hostName: byId.get(p.hostId)!.name,
        title: p.title,
        severity: p.severity,
        since: T0 - p.ageMs,
        acknowledged: p.acknowledged,
      }))

      const cycleStart = Math.floor(now / TRANSIENT_CYCLE) * TRANSIENT_CYCLE
      if (now - cycleStart < TRANSIENT_ACTIVE) {
        problems.push({
          id: `t-${cycleStart}`,
          hostId: 'h19',
          hostName: 'ap-lobby-02',
          title: 'Wi-Fi client association failures above threshold',
          severity: 3,
          since: cycleStart,
          acknowledged: false,
        })
      }

      const hosts: Host[] = HOSTS.map((def) => ({
        id: def.id,
        name: def.name,
        kind: def.kind,
        ip: def.ip,
        group: def.group,
        status: def.status,
        enabled: def.status !== 'unknown',
        latencyMs: latest(def, 'latency', now),
        cpu: latest(def, 'cpu', now),
      }))

      return { hosts, problems, services: demoServices(byId, now), fetchedAt: now }
    },

    async metrics(hostId, range): Promise<MetricSet> {
      await wait(250)
      const now = Date.now()
      const defs = hostId ? HOSTS.filter((h) => h.id === hostId) : HOSTS
      const result: MetricSet = {}
      for (const metric of METRICS) {
        const sum = !hostId && (metric === 'trafficIn' || metric === 'trafficOut')
        result[metric] = series(defs, metric, range, now, sum ? 'sum' : 'avg')
      }
      return result
    },
  }
}
