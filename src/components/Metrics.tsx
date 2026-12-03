import type { CSSProperties, ReactNode } from 'react'
import { Activity, ArrowDownUp, Cpu, Gauge } from 'lucide-react'
import type { DataSource, MetricSet, RangeKey } from '../data/types'
import { CHART_POINTS, RANGE_MS } from '../data/types'
import { useMetrics } from '../hooks/useMetrics'
import { stagger } from '../lib/stagger'
import { formatMbps, formatMetric } from '../lib/format'
import { RANGE_OPTIONS } from '../lib/ranges'
import { AreaChart } from './AreaChart'
import type { ChartSeries } from './AreaChart'
import { Skeleton } from './bits'
import { Segmented } from './Segmented'

export type PanelKey = 'latency' | 'loss' | 'traffic' | 'cpu'

interface PanelDef {
  title: string
  icon: ReactNode
  series: { metric: keyof MetricSet; label: string; color: string }[]
  format: (v: number) => string
  axis: (v: number) => string
}

const trim = (v: number) => String(Number(v.toFixed(v < 10 ? 1 : 0)))

const PANELS: Record<PanelKey, PanelDef> = {
  latency: {
    title: 'Latency',
    icon: <Gauge size={16} aria-hidden="true" />,
    series: [{ metric: 'latency', label: 'Round trip', color: 'var(--chart-1)' }],
    format: (v) => formatMetric('latency', v),
    axis: (v) => `${trim(v)} ms`,
  },
  loss: {
    title: 'Packet loss',
    icon: <Activity size={16} aria-hidden="true" />,
    series: [{ metric: 'loss', label: 'Loss', color: 'var(--chart-4)' }],
    format: (v) => formatMetric('loss', v),
    axis: (v) => `${trim(v)}%`,
  },
  traffic: {
    title: 'Traffic',
    icon: <ArrowDownUp size={16} aria-hidden="true" />,
    series: [
      { metric: 'trafficIn', label: 'In', color: 'var(--chart-1)' },
      { metric: 'trafficOut', label: 'Out', color: 'var(--chart-2)' },
    ],
    format: formatMbps,
    axis: (v) => (v >= 1000 ? `${trim(v / 1000)}G` : `${trim(v)}M`),
  },
  cpu: {
    title: 'CPU',
    icon: <Cpu size={16} aria-hidden="true" />,
    series: [{ metric: 'cpu', label: 'Utilisation', color: 'var(--chart-3)' }],
    format: (v) => formatMetric('cpu', v),
    axis: (v) => `${trim(v)}%`,
  },
}

interface PanelProps {
  panel: PanelKey
  data: MetricSet | null
  dataKey: string | null
  /** When the data was fetched (right edge of the time axis). */
  fetchedAt: number
  range: RangeKey
  height?: number
  className?: string
  style?: CSSProperties
  /** Extra text after the title, e.g. "network average". */
  scope?: string
}

/** A chart card: title, current value, legend and the chart itself. */
export function MetricPanel({ panel, data, dataKey, fetchedAt, range, height = 180, className = 'card glass', style, scope }: PanelProps) {
  const def = PANELS[panel]
  const series: ChartSeries[] = def.series.map((s) => ({
    key: s.metric,
    label: s.label,
    color: s.color,
    points: data?.[s.metric] ?? [],
  }))
  // A value older than three sample steps is not "now" (e.g. the host went offline).
  const step = RANGE_MS[range] / CHART_POINTS
  const latest = series.map((s) => {
    const last = s.points[s.points.length - 1]
    return last && last.t >= fetchedAt - step * 3 ? last.v : undefined
  })
  const hasAny = series.some((s) => s.points.length > 0)
  const domain: [number, number] = [fetchedAt - RANGE_MS[range], fetchedAt]

  return (
    <section className={className} style={style} aria-label={def.title}>
      <div className="metric-head">
        <div>
          <h3 className="card-title">
            {def.icon}
            {def.title}
            {scope && <span className="subtle" style={{ fontWeight: 500 }}>{scope}</span>}
          </h3>
          <div className="metric-value num">
            {data === null ? (
              <Skeleton w={110} h={28} />
            ) : latest[0] === undefined ? (
              <span className="subtle" style={{ fontSize: "1rem", fontWeight: 600 }}>
                {hasAny ? "No recent data" : "No data"}
              </span>
            ) : (
              series.map((s, k) => (
                <span key={s.key}>
                  {k > 0 && <span className="subtle"> / </span>}
                  {latest[k] === undefined ? '—' : def.format(latest[k]!)}
                </span>
              ))
            )}
          </div>
        </div>
        {series.length > 1 && (
          <div className="metric-legend" aria-hidden="true">
            {series.map((s) => (
              <span key={s.key}>
                <i style={{ '--c': s.color } as CSSProperties} />
                {s.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {data === null ? (
        <Skeleton h={height} r={12} />
      ) : (
        <AreaChart
          series={series}
          range={range}
          format={def.format}
          axisFormat={def.axis}
          revealKey={dataKey ?? range}
          domain={domain}
          height={height}
          label={`${def.title} over the last ${range}`}
        />
      )}
    </section>
  )
}

/** One metric for one host over the last hour: context inside the problem sheet. */
export function HostContextChart({
  source,
  hostId,
  tick,
  panel,
}: {
  source: DataSource
  hostId: string
  tick: number
  panel: PanelKey
}) {
  const { data, dataKey, fetchedAt } = useMetrics(source, hostId, "1h", tick)
  return (
    <MetricPanel panel={panel} data={data} dataKey={dataKey} fetchedAt={fetchedAt} range="1h" height={140} className="sheet-chart" scope="last hour" />
  )
}

/** Overview section: network-wide charts with one shared time-range picker. */
export function NetworkPerformance({
  source,
  tick,
  range,
  onRangeChange,
}: {
  source: DataSource
  tick: number
  range: RangeKey
  onRangeChange: (r: RangeKey) => void
}) {
  const { data, dataKey, fetchedAt } = useMetrics(source, null, range, tick)
  // Live traffic sums each host's busiest interface (see data/live.ts), so say so honestly.
  const scope = 'network average'
  const trafficScope = source.mode === 'demo' ? 'network total' : 'busiest links'
  return (
    <section className="section" aria-labelledby="perf-title">
      <div className="section-head">
        <div>
          <p className="eyebrow">Live</p>
          <h2 className="section-title" id="perf-title">
            Network performance
          </h2>
        </div>
        <Segmented size="sm" label="Time range" value={range} onChange={onRangeChange} options={RANGE_OPTIONS} />
      </div>
      <div className="charts stagger">
        {(['latency', 'traffic', 'loss', 'cpu'] as PanelKey[]).map((k, n) => (
          <MetricPanel
            key={k}
            panel={k}
            data={data}
            dataKey={dataKey}
            fetchedAt={fetchedAt}
            range={range}
            scope={k === 'traffic' ? trafficScope : scope}
            style={stagger(n + 4)}
          />
        ))}
      </div>
    </section>
  )
}
