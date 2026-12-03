import type { Snapshot } from '../data/types'

export type HealthStatus = 'healthy' | 'degraded' | 'critical'

export interface HealthSummary {
  status: HealthStatus
  score: number
  total: number
  up: number
  down: number
  unknown: number
  /** Problem counts indexed by severity 0..5. */
  bySeverity: number[]
  problems: number
  avgLatencyMs: number | null
}

// How much each active problem costs the score, by severity.
const SEVERITY_WEIGHT = [0, 0.5, 1.5, 3, 6, 12]

export function summarize(snapshot: Snapshot): HealthSummary {
  const { hosts, problems } = snapshot
  const total = hosts.length
  const up = hosts.filter((h) => h.status === 'up').length
  const down = hosts.filter((h) => h.status === 'down').length
  const unknown = total - up - down

  const bySeverity = [0, 0, 0, 0, 0, 0]
  for (const p of problems) bySeverity[p.severity]++

  const downRatio = total ? down / total : 0
  const penalty = downRatio * 60 + problems.reduce((sum, p) => sum + SEVERITY_WEIGHT[p.severity], 0)
  const score = Math.round(Math.max(0, Math.min(100, 100 - penalty)))

  let status: HealthStatus = 'healthy'
  if (bySeverity[5] > 0 || downRatio >= 0.25 || score < 50) status = 'critical'
  else if (down > 0 || problems.some((p) => p.severity >= 2) || score < 90) status = 'degraded'

  const latencies = hosts.map((h) => h.latencyMs).filter((v): v is number => v !== null)
  const avgLatencyMs = latencies.length ? latencies.reduce((a, b) => a + b, 0) / latencies.length : null

  return { status, score, total, up, down, unknown, bySeverity, problems: problems.length, avgLatencyMs }
}

export const STATUS_LABEL: Record<HealthStatus, string> = {
  healthy: 'Healthy',
  degraded: 'Degraded',
  critical: 'Critical',
}

export function headline(s: HealthSummary): string {
  if (s.status === 'healthy') return 'All systems operational'
  const parts: string[] = []
  if (s.down) parts.push(`${s.down} ${s.down === 1 ? 'host' : 'hosts'} down`)
  if (s.problems) parts.push(`${s.problems} active ${s.problems === 1 ? 'problem' : 'problems'}`)
  // Non-breaking spaces keep each phrase whole, so a line never ends on a bare number.
  return parts.map((p) => p.replace(/ /g, ' ')).join(' · ') || 'Performance below target'
}
