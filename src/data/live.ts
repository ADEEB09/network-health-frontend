// Live data source: maps the monitoring server's API onto the shared DataSource contract.

import * as api from '../zabbix'
import type { ZbxHost, ZbxItem } from '../zabbix'
import type { DataSource, Host, HostKind, HostStatus, MetricKey, MetricSet, Point, Problem, Severity } from './types'
import { CHART_POINTS, RANGE_MS } from './types'

// Item key prefixes we know how to chart, per metric.
const METRIC_KEYS: Record<MetricKey, string[]> = {
  latency: ['icmppingsec'],
  loss: ['icmppingloss'],
  trafficIn: ['net.if.in['],
  trafficOut: ['net.if.out['],
  cpu: ['system.cpu.util'],
}

function guessKind(name: string, group: string): HostKind {
  const s = `${name} ${group}`.toLowerCase()
  if (/core/.test(s)) return 'core'
  if (/fw|firewall/.test(s)) return 'firewall'
  if (/\bap\b|ap-|wifi|wi-fi|wlan|wireless/.test(s)) return 'ap'
  if (/rtr|router|wan/.test(s)) return 'router'
  if (/sw|switch/.test(s)) return 'access'
  if (/srv|server|host|linux|windows/.test(s)) return 'server'
  return 'other'
}

function statusOf(host: ZbxHost): HostStatus {
  if (host.status !== '0') return 'unknown'
  const states = host.interfaces.map((i) => i.available)
  if (states.includes('1')) return 'up'
  if (states.includes('2')) return 'down'
  return 'unknown'
}

/** Pick the most useful item for a metric on one host. */
function pickItem(items: ZbxItem[], metric: MetricKey): ZbxItem | undefined {
  const candidates = items.filter((i) => METRIC_KEYS[metric].some((k) => i.key_.startsWith(k)))
  if (metric === 'cpu') {
    return (
      candidates.find((i) => i.key_ === 'system.cpu.util') ??
      candidates.find((i) => i.key_ === 'system.cpu.util[,idle]') ??
      candidates[0]
    )
  }
  return candidates[0]
}

function toNumber(raw: string, item: ZbxItem, metric: MetricKey): number {
  let v = Number(raw)
  if (metric === 'cpu' && item.key_.includes('idle')) v = 100 - v
  if (metric === 'latency') v = v * 1000 // seconds -> ms
  if (metric === 'trafficIn' || metric === 'trafficOut') v = v / 1_000_000 // bps -> Mbps
  return v
}

/** Average raw points into evenly spaced buckets so every range draws the same density. */
function downsample(points: Point[], from: number, to: number): Point[] {
  const step = (to - from) / CHART_POINTS
  const buckets = new Map<number, { sum: number; n: number }>()
  for (const p of points) {
    const b = Math.min(CHART_POINTS - 1, Math.floor((p.t - from) / step))
    if (b < 0) continue
    const cur = buckets.get(b) ?? { sum: 0, n: 0 }
    cur.sum += p.v
    cur.n++
    buckets.set(b, cur)
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([b, { sum, n }]) => ({ t: from + (b + 0.5) * step, v: sum / n }))
}

export function createLiveSource(): DataSource {
  return {
    mode: 'live',
    requiresLogin: true,
    login: api.login,
    logout: api.logout,

    async snapshot() {
      const [zHosts, triggers] = await Promise.all([api.getHosts(), api.getProblems()])
      const items = zHosts.length
        ? await api.getItemsByKeyPrefix(['icmppingsec', 'system.cpu.util'], zHosts.map((h) => h.hostid))
        : []

      const hosts: Host[] = zHosts.map((h) => {
        const own = items.filter((i) => i.hostid === h.hostid)
        const lat = pickItem(own, 'latency')
        const cpu = pickItem(own, 'cpu')
        const main = h.interfaces.find((i) => i.main === '1') ?? h.interfaces[0]
        const group = h.hostgroups[0]?.name ?? ''
        return {
          id: h.hostid,
          name: h.name || h.host,
          kind: guessKind(h.name || h.host, group),
          ip: main ? main.ip || main.dns : '',
          group,
          status: statusOf(h),
          enabled: h.status === '0',
          latencyMs: lat && lat.lastvalue !== '' ? toNumber(lat.lastvalue, lat, 'latency') : null,
          cpu: cpu && cpu.lastvalue !== '' ? toNumber(cpu.lastvalue, cpu, 'cpu') : null,
        }
      })

      const problems: Problem[] = triggers.map((t) => {
        const host = t.hosts[0]
        const ev = Array.isArray(t.lastEvent) ? undefined : t.lastEvent
        return {
          id: t.triggerid,
          hostId: host?.hostid ?? '',
          hostName: host ? host.name || host.host : 'Unknown host',
          title: t.description,
          severity: Math.min(5, Math.max(0, Number(t.priority))) as Severity,
          since: Number(t.lastchange) * 1000,
          acknowledged: ev?.acknowledged === '1',
        }
      })

      return { hosts, problems, fetchedAt: Date.now() }
    },

    async metrics(hostId, range) {
      const to = Date.now()
      const from = to - RANGE_MS[range]
      const prefixes = Object.values(METRIC_KEYS).flat()
      const items = await api.getItemsByKeyPrefix(prefixes, hostId ? [hostId] : undefined)

      // Network-wide view in Live mode: chart the first host that reports each metric.
      const result: MetricSet = {}
      await Promise.all(
        (Object.keys(METRIC_KEYS) as MetricKey[]).map(async (metric) => {
          const item = pickItem(items, metric)
          if (!item) return
          const vt = Number(item.value_type)
          if (vt !== 0 && vt !== 3) return
          const raw = await api.getHistory([item.itemid], vt, from, to)
          const points = raw.map((p) => ({ t: Number(p.clock) * 1000, v: toNumber(p.value, item, metric) }))
          result[metric] = downsample(points, from, to)
        }),
      )
      return result
    },
  }
}
