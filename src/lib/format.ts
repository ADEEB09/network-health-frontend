import type { MetricKey, RangeKey } from '../data/types'

export function formatDuration(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60_000))
  if (totalMin < 1) return 'under a minute'
  const d = Math.floor(totalMin / 1440)
  const h = Math.floor((totalMin % 1440) / 60)
  const m = totalMin % 60
  if (d) return `${d}d ${h}h`
  if (h) return `${h}h ${m}m`
  return `${m}m`
}

export function formatAgo(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  return `${formatDuration(ms)} ago`
}

export function formatDateTime(t: number): string {
  return new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatTick(t: number, range: RangeKey): string {
  return new Date(t).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: range === '24h' ? undefined : '2-digit',
  })
}

export function formatMbps(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10_000 ? 0 : 2)} Gbps`
  return `${v.toFixed(v >= 100 ? 0 : 1)} Mbps`
}

export function formatMetric(metric: MetricKey, v: number): string {
  switch (metric) {
    case 'latency':
      return `${v.toFixed(v >= 10 ? 1 : 2)} ms`
    case 'loss':
      return `${v.toFixed(2)}%`
    case 'cpu':
      return `${v.toFixed(0)}%`
    case 'trafficIn':
    case 'trafficOut':
      return formatMbps(v)
  }
}
