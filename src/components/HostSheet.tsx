import { useState } from 'react'
import { CircleCheck } from 'lucide-react'
import type { DataSource, Host, Problem, RangeKey } from '../data/types'
import { useMetrics } from '../hooks/useMetrics'
import { useNow } from '../hooks/useNow'
import { formatDuration } from '../lib/format'
import { KIND_LABEL } from '../lib/hostKind'
import { RANGE_OPTIONS } from '../lib/ranges'
import { HostIcon, HostStatusLabel, SeverityBadge } from './bits'
import { MetricPanel } from './Metrics'
import { Segmented } from './Segmented'
import { Sheet } from './Sheet'

interface Props {
  open: boolean
  host: Host | null
  problems: Problem[]
  source: DataSource
  tick: number
  onClose: () => void
  onOpenProblem: (p: Problem) => void
}

export function HostSheet({ open, host, problems, source, tick, onClose, onOpenProblem }: Props) {
  if (!host) return null
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={`Host: ${host.name}`}
      header={
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 }}>
          <span className="host-icon" style={{ width: 48, height: 48, borderRadius: 14 }}>
            <HostIcon kind={host.kind} size={22} />
          </span>
          <div style={{ minWidth: 0 }}>
            <HostStatusLabel status={host.status} />
            <h2 className="sheet-title" style={{ marginTop: 2 }}>
              {host.name}
            </h2>
            <p className="subtle" style={{ margin: 0 }}>
              {KIND_LABEL[host.kind]} · {host.group || 'Ungrouped'}
            </p>
          </div>
        </div>
      }
    >
      <HostSheetBody host={host} problems={problems} source={source} tick={tick} onOpenProblem={onOpenProblem} />
    </Sheet>
  )
}

function HostSheetBody({
  host,
  problems,
  source,
  tick,
  onOpenProblem,
}: {
  host: Host
  problems: Problem[]
  source: DataSource
  tick: number
  onOpenProblem: (p: Problem) => void
}) {
  const [range, setRange] = useState<RangeKey>('1h')
  const { data, dataKey, fetchedAt } = useMetrics(source, host.id, range, tick)
  const now = useNow(30_000)

  return (
    <>
      <dl className="facts">
        <div className="fact">
          <dt>IP address</dt>
          <dd className="num" style={{ fontFamily: 'var(--font-mono)' }}>
            {host.ip || '—'}
          </dd>
        </div>
        <div className="fact">
          <dt>Monitoring</dt>
          <dd>{host.enabled ? 'Enabled' : 'Disabled'}</dd>
        </div>
        <div className="fact">
          <dt>Latency now</dt>
          <dd className="num">{host.latencyMs === null ? '—' : `${host.latencyMs.toFixed(2)} ms`}</dd>
        </div>
        <div className="fact">
          <dt>CPU now</dt>
          <dd className="num">{host.cpu === null ? '—' : `${Math.round(host.cpu)}%`}</dd>
        </div>
      </dl>

      <div>
        <div className="card-head" style={{ marginBottom: 10 }}>
          <h3 className="card-title">Active problems</h3>
          <span className="subtle num">{problems.length}</span>
        </div>
        {problems.length === 0 ? (
          <p className="muted" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <CircleCheck size={16} aria-hidden="true" style={{ color: 'var(--ok)' }} /> No active problems on this host.
          </p>
        ) : (
          <div className="mini-list">
            {problems.map((p) => (
              <button key={p.id} type="button" className="mini-item" onClick={() => onOpenProblem(p)}>
                <SeverityBadge severity={p.severity} />
                <span>{p.title}</span>
                <span className="subtle num">{formatDuration(now - p.since)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="card-head" style={{ marginBottom: 10 }}>
          <h3 className="card-title">Metrics</h3>
          <Segmented size="sm" label="Time range" value={range} onChange={setRange} options={RANGE_OPTIONS} />
        </div>
        <div className="sheet-charts">
          {(['latency', 'cpu', 'traffic', 'loss'] as const).map((k) => (
            <MetricPanel key={k} panel={k} data={data} dataKey={dataKey} fetchedAt={fetchedAt} range={range} height={140} className="sheet-chart" />
          ))}
        </div>
      </div>
    </>
  )
}
