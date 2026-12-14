// The one data contract the UI depends on. Demo and Live sources both implement DataSource,
// so no component knows (or cares) where the numbers come from.

export type DataMode = 'demo' | 'live'

/** 0 Not classified, 1 Information, 2 Warning, 3 Average, 4 High, 5 Disaster */
export type Severity = 0 | 1 | 2 | 3 | 4 | 5

export type HostStatus = 'up' | 'down' | 'unknown'

export type HostKind = 'core' | 'access' | 'firewall' | 'router' | 'server' | 'ap' | 'other'

export interface Host {
  id: string
  name: string
  kind: HostKind
  ip: string
  group: string
  status: HostStatus
  /** Monitoring enabled for this host. */
  enabled: boolean
  /** Latest round-trip time in ms, if the source has it. */
  latencyMs: number | null
  /** Latest CPU utilisation in %, if the source has it. */
  cpu: number | null
}

export interface Problem {
  id: string
  hostId: string
  hostName: string
  title: string
  severity: Severity
  /** Epoch ms when the problem started. */
  since: number
  acknowledged: boolean
}

/** A piece of software found on a machine (an open port that is checked every minute). */
export interface Service {
  /** Host id + port: stable between refreshes. */
  id: string
  hostId: string
  hostName: string
  ip: string
  /** What it is, e.g. "HRMS" or "PostgreSQL". */
  name: string
  port: number
  status: HostStatus
  /** Latest time to answer, in ms. */
  responseMs: number | null
  /** Epoch ms of the latest check, if any. */
  checkedAt: number | null
}

export interface Snapshot {
  hosts: Host[]
  problems: Problem[]
  services: Service[]
  fetchedAt: number
}

export type RangeKey = '1h' | '6h' | '24h'

export type MetricKey = 'latency' | 'loss' | 'trafficIn' | 'trafficOut' | 'cpu'

export interface Point {
  t: number
  v: number
}

export type MetricSet = Partial<Record<MetricKey, Point[]>>

export interface DataSource {
  readonly mode: DataMode
  readonly requiresLogin: boolean
  login(username: string, password: string): Promise<void>
  logout(): void
  snapshot(): Promise<Snapshot>
  /** Time series for one host, or network-wide aggregates when hostId is null. */
  metrics(hostId: string | null, range: RangeKey): Promise<MetricSet>
}

export const RANGE_MS: Record<RangeKey, number> = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
}

/** Target number of points per chart, whatever the range. */
export const CHART_POINTS = 120
