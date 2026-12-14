// Live data source: maps the monitoring server's API onto the shared DataSource contract.

import { SERVER_AUTH } from '../config'
import * as api from '../zabbix'
import type { ZbxHost, ZbxItem, ZbxServiceItem } from '../zabbix'
import type { DataSource, Host, HostKind, HostStatus, MetricKey, MetricSet, Point, Problem, Service, Severity } from './types'
import { CHART_POINTS, RANGE_MS } from './types'

// Item key prefixes we know how to chart, per metric.
const METRIC_KEYS: Record<MetricKey, string[]> = {
  latency: ['icmppingsec'],
  loss: ['icmppingloss'],
  trafficIn: ['net.if.in['],
  trafficOut: ['net.if.out['],
  cpu: ['system.cpu.util'],
}

// Host groups created by scripts/zabbix-provision.mjs: "Sites/<location>" and "Network/<type>".
const SITE_PREFIX = 'Sites/'

/** Device type from the host's groups first (set deliberately), then from its name. */
function guessKind(name: string, groups: string[]): HostKind {
  // Zabbix puts every discovered host in "Discovered hosts"; that says nothing about its type.
  const byGroup = groups
    .filter((g) => !g.startsWith(SITE_PREFIX) && g !== 'Discovered hosts')
    .join(' ')
    .toLowerCase()
  if (byGroup) {
    const k = kindFrom(byGroup)
    if (k !== 'other') return k
  }
  return kindFrom(name.toLowerCase())
}

function kindFrom(s: string): HostKind {
  if (/core/.test(s)) return 'core'
  if (/fw|firewall/.test(s)) return 'firewall'
  if (/\bap\b|ap-|wifi|wi-fi|wlan|wireless/.test(s)) return 'ap'
  if (/rtr|router|wan/.test(s)) return 'router'
  if (/sw|switch/.test(s)) return 'access'
  if (/srv|server|linux|windows/.test(s)) return 'server'
  return 'other'
}

/** Where the host is: its "Sites/..." group, else its first group. */
function locationOf(groups: string[]): string {
  const site = groups.find((g) => g.startsWith(SITE_PREFIX))
  return site ? site.slice(SITE_PREFIX.length) : (groups[0] ?? '')
}

/** The ping reachability item (icmpping or icmpping[...]), if the host has one. */
const isReachItem = (i: ZbxItem) => i.key_ === 'icmpping' || i.key_.startsWith('icmpping[')

/**
 * Up/down. Ping is the truth for network gear: many devices have no agent, and an SNMP
 * timeout (wrong community) does not mean the device is down. Without a ping result,
 * fall back to the availability Zabbix reports for the host's interfaces.
 */
function statusOf(host: ZbxHost, reach: ZbxItem | undefined): HostStatus {
  if (host.status !== '0') return 'unknown'
  if (reach && reach.lastvalue !== '') return reach.lastvalue === '1' ? 'up' : 'down'
  const states = host.interfaces.map((i) => i.available)
  if (states.includes('1')) return 'up'
  if (states.includes('2')) return 'down'
  return 'unknown'
}

// net.tcp.service[<check>,<ip>,<port>] and net.tcp.service.perf[...], as the service templates
// from scripts/zabbix-provision.mjs create them.
const SERVICE_KEY = /^net\.tcp\.service(\.perf)?\[([a-z]+),[^,\]]*,(\d+)\]$/

/** Software found on each machine, from its service check items. */
function toServices(items: ZbxServiceItem[], hosts: Map<string, ZbxHost>): Service[] {
  const byId = new Map<string, Service>()
  for (const item of items) {
    const m = SERVICE_KEY.exec(item.key_)
    const host = hosts.get(item.hostid)
    if (!m || !host) continue
    const port = Number(m[3])
    const id = `${item.hostid}:${port}`
    const main = host.interfaces.find((i) => i.main === '1') ?? host.interfaces[0]
    const svc = byId.get(id) ?? {
      id,
      hostId: host.hostid,
      hostName: host.name || host.host,
      ip: main ? main.ip || main.dns : '',
      name: `Port ${port}`,
      port,
      status: 'unknown' as HostStatus,
      responseMs: null,
      checkedAt: null,
    }
    const checked = item.state === '0' && item.lastclock !== '0' && item.lastvalue !== ''
    if (m[1]) {
      // Response time: 0 means no answer, not an instant one.
      const v = Number(item.lastvalue)
      if (checked && v > 0) svc.responseMs = v * 1000
    } else {
      svc.name = item.name.replace(/^Service:\s*/, '') || svc.name
      svc.status = checked ? (item.lastvalue === '1' ? 'up' : 'down') : 'unknown'
      svc.checkedAt = checked ? Number(item.lastclock) * 1000 : null
    }
    byId.set(id, svc)
  }
  return [...byId.values()]
}

// Network-wide charts aggregate at most this many hosts, so a refresh stays light even on a
// large installation.
const MAX_NETWORK_HOSTS = 30
// Network-wide 24h charts read hourly trends for everything older than this, raw history after.
const TREND_SPLIT_MS = 2 * 60 * 60 * 1000
// The item catalogue changes rarely; re-read it every few minutes, not on every refresh.
const ITEM_CACHE_MS = 5 * 60 * 1000

const isChartable = (i: ZbxItem) => i.value_type === '0' || i.value_type === '3'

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
  if (metric === 'trafficIn' || metric === 'trafficOut') {
    // A switch has dozens of interfaces; the busiest one is almost always the uplink.
    return [...candidates].sort((a, b) => (Number(b.lastvalue) || 0) - (Number(a.lastvalue) || 0))[0]
  }
  return candidates[0]
}

/**
 * Zabbix stores icmppingsec = 0 when the host did not answer, not a real 0 ms. Treat it as
 * no data, so an outage reads as "no reply" instead of the best latency on the network.
 */
const isNoReply = (raw: string, metric: MetricKey) => metric === 'latency' && Number(raw) === 0

function toNumber(raw: string, item: ZbxItem, metric: MetricKey): number {
  let v = Number(raw)
  if (metric === 'cpu' && item.key_.includes('idle')) v = 100 - v
  if (metric === 'latency') v = v * 1000 // seconds -> ms
  if (metric === 'trafficIn' || metric === 'trafficOut') v = v / 1_000_000 // bps -> Mbps
  return v
}

/** Average raw points into evenly spaced buckets (index -> mean), so every range draws the same density. */
function bucketize(points: Point[], from: number, to: number): Map<number, number> {
  const step = (to - from) / CHART_POINTS
  const acc = new Map<number, { sum: number; n: number }>()
  for (const p of points) {
    const b = Math.min(CHART_POINTS - 1, Math.floor((p.t - from) / step))
    if (b < 0) continue
    const cur = acc.get(b) ?? { sum: 0, n: 0 }
    cur.sum += p.v
    cur.n++
    acc.set(b, cur)
  }
  return new Map([...acc].map(([b, { sum, n }]) => [b, sum / n]))
}

function toPoints(buckets: Map<number, number>, from: number, to: number): Point[] {
  const step = (to - from) / CHART_POINTS
  return [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([b, v]) => ({ t: from + (b + 0.5) * step, v }))
}

/**
 * Raw points per item for [from, to]. With `useTrends`, everything older than TREND_SPLIT_MS
 * comes from hourly trends, which keeps a 24h, many-host request small.
 */
async function fetchPoints(items: ZbxItem[], metric: MetricKey, from: number, to: number, useTrends: boolean) {
  const byId = new Map(items.map((i) => [i.itemid, i]))
  const out = new Map<string, Point[]>(items.map((i) => [i.itemid, []]))
  const add = (itemid: string, t: number, raw: string) => {
    const item = byId.get(itemid)
    if (item && !isNoReply(raw, metric)) out.get(itemid)!.push({ t, v: toNumber(raw, item, metric) })
  }

  const split = useTrends ? to - TREND_SPLIT_MS : from
  const byType = new Map<number, string[]>()
  for (const i of items) {
    const vt = Number(i.value_type)
    byType.set(vt, [...(byType.get(vt) ?? []), i.itemid])
  }

  await Promise.all([
    useTrends
      ? api.getTrends(items.map((i) => i.itemid), from, split).then((rows) => {
          // A trend row covers one hour starting at `clock`; plot it mid-hour.
          for (const r of rows) add(r.itemid, Number(r.clock) * 1000 + 30 * 60 * 1000, r.value_avg)
        })
      : Promise.resolve(),
    ...[...byType].map(([vt, ids]) =>
      api.getHistory(ids, vt, split, to).then((rows) => {
        for (const r of rows) add(r.itemid, Number(r.clock) * 1000, r.value)
      }),
    ),
  ])
  return out
}

export function createLiveSource(): DataSource {
  const itemCache = new Map<string, { at: number; items: Promise<ZbxItem[]> }>()
  const prefixes = Object.values(METRIC_KEYS).flat()

  function chartItems(hostId: string | null): Promise<ZbxItem[]> {
    const key = hostId ?? '*'
    const hit = itemCache.get(key)
    if (hit && Date.now() - hit.at < ITEM_CACHE_MS) return hit.items
    const items = api.getItemsByKeyPrefix(prefixes, hostId ? [hostId] : undefined).then((all) => all.filter(isChartable))
    itemCache.set(key, { at: Date.now(), items })
    items.catch(() => itemCache.delete(key)) // never cache a failure
    return items
  }

  return {
    mode: 'live',
    requiresLogin: !SERVER_AUTH,
    login: api.login,
    logout: api.logout,

    async snapshot() {
      const [zHosts, triggers, serviceItems] = await Promise.all([api.getHosts(), api.getProblems(), api.getServiceItems()])
      const items = zHosts.length
        ? await api.getItemsByKeyPrefix(['icmpping', 'system.cpu.util'], zHosts.map((h) => h.hostid))
        : []

      const hosts: Host[] = zHosts.map((h) => {
        const own = items.filter((i) => i.hostid === h.hostid)
        const lat = pickItem(own, 'latency')
        const cpu = pickItem(own, 'cpu')
        const main = h.interfaces.find((i) => i.main === '1') ?? h.interfaces[0]
        const groups = h.hostgroups.map((g) => g.name)
        return {
          id: h.hostid,
          name: h.name || h.host,
          kind: guessKind(h.name || h.host, groups),
          ip: main ? main.ip || main.dns : '',
          group: locationOf(groups),
          status: statusOf(h, own.find(isReachItem)),
          enabled: h.status === '0',
          latencyMs: lat && lat.lastvalue !== '' && !isNoReply(lat.lastvalue, 'latency') ? toNumber(lat.lastvalue, lat, 'latency') : null,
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

      const services = toServices(serviceItems, new Map(zHosts.map((h) => [h.hostid, h])))

      return { hosts, problems, services, fetchedAt: Date.now() }
    },

    async metrics(hostId, range) {
      const to = Date.now()
      const from = to - RANGE_MS[range]
      const items = await chartItems(hostId)

      // One item per host and metric. Network-wide: up to MAX_NETWORK_HOSTS hosts, aggregated
      // per time bucket (traffic is summed, everything else averaged).
      const byHost = new Map<string, ZbxItem[]>()
      for (const i of items) byHost.set(i.hostid, [...(byHost.get(i.hostid) ?? []), i])

      const result: MetricSet = {}
      await Promise.all(
        (Object.keys(METRIC_KEYS) as MetricKey[]).map(async (metric) => {
          const picked: ZbxItem[] = []
          for (const own of byHost.values()) {
            const item = pickItem(own, metric)
            if (item) picked.push(item)
            if (picked.length >= MAX_NETWORK_HOSTS) break
          }
          if (!picked.length) return

          const useTrends = hostId === null && range === '24h'
          const raw = await fetchPoints(picked, metric, from, to, useTrends)
          const sum = metric === 'trafficIn' || metric === 'trafficOut'
          const acc = new Map<number, { total: number; n: number }>()
          for (const points of raw.values()) {
            for (const [b, v] of bucketize(points, from, to)) {
              const cur = acc.get(b) ?? { total: 0, n: 0 }
              cur.total += v
              cur.n++
              acc.set(b, cur)
            }
          }
          if (!acc.size) return
          const merged = new Map([...acc].map(([b, { total, n }]) => [b, sum ? total : total / n]))
          result[metric] = toPoints(merged, from, to)
        }),
      )
      return result
    },
  }
}
