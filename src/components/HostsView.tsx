import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Search, ServerOff } from 'lucide-react'
import type { Host, HostKind, HostStatus, Snapshot } from '../data/types'
import { stagger } from '../lib/stagger'
import { cpuColor, KIND_LABEL } from '../lib/hostKind'
import { HostIcon, HostStatusLabel, Skeleton } from './bits'
import { Segmented } from './Segmented'

type StatusFilter = 'all' | HostStatus

interface Props {
  snapshot: Snapshot | null
  onOpenHost: (h: Host) => void
}

const STATUS_RANK: Record<HostStatus, number> = { down: 0, unknown: 1, up: 2 }

export function HostsView({ snapshot, onOpenHost }: Props) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [kind, setKind] = useState<HostKind | 'all'>('all')

  const hosts = useMemo(() => snapshot?.hosts ?? [], [snapshot])
  const problemsByHost = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of snapshot?.problems ?? []) m.set(p.hostId, (m.get(p.hostId) ?? 0) + 1)
    return m
  }, [snapshot])

  const count = (s: HostStatus) => hosts.filter((h) => h.status === s).length
  const kinds = [...new Set(hosts.map((h) => h.kind))]

  const q = query.trim().toLowerCase()
  const visible = hosts
    .filter((h) => status === 'all' || h.status === status)
    .filter((h) => kind === 'all' || h.kind === kind)
    .filter((h) => !q || h.name.toLowerCase().includes(q) || h.ip.includes(q) || h.group.toLowerCase().includes(q))
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.name.localeCompare(b.name))

  return (
    <div>
      <div className="section-head">
        <div>
          <p className="eyebrow">Hosts</p>
          <h1 className="display">
            {snapshot ? (
              <>
                <span className="num">{count('up')}</span> of <span className="num">{hosts.length}</span> online
              </>
            ) : (
              'Loading…'
            )}
          </h1>
        </div>
        <Segmented
          size="sm"
          label="Filter by status"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: `All ${hosts.length}` },
            { value: 'up', label: `Online ${count('up')}` },
            { value: 'down', label: `Offline ${count('down')}` },
            { value: 'unknown', label: `Unknown ${count('unknown')}` },
          ]}
        />
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Search hosts</span>
          <input
            type="search"
            placeholder="Search name, IP or location"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="chips" role="group" aria-label="Filter by type">
          <button type="button" className="chip" aria-pressed={kind === 'all'} onClick={() => setKind('all')}>
            All types
          </button>
          {kinds.map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
              <HostIcon kind={k} size={14} />
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      </div>

      {!snapshot && (
        <div className="host-grid" aria-busy="true" aria-label="Loading hosts">
          {Array.from({ length: 12 }, (_, n) => (
            <div key={n} className="host-card glass">
              <div className="host-top">
                <Skeleton w={38} h={38} r={12} />
                <Skeleton w={64} h={14} />
              </div>
              <Skeleton w="70%" h={16} />
              <Skeleton w="100%" h={30} />
            </div>
          ))}
        </div>
      )}

      {snapshot && visible.length === 0 && (
        <div className="empty glass card">
          <ServerOff size={28} aria-hidden="true" style={{ color: 'var(--text-3)' }} />
          <p className="muted">No hosts match these filters.</p>
        </div>
      )}

      <div className="host-grid stagger">
        {visible.map((h, n) => {
          const problems = problemsByHost.get(h.id) ?? 0
          return (
            <button
              key={h.id}
              type="button"
              className="host-card glass"
              data-status={h.status}
              style={stagger(n)}
              onClick={() => onOpenHost(h)}
              aria-label={`${h.name}, ${h.status === 'up' ? 'online' : h.status === 'down' ? 'offline' : 'status unknown'}${problems ? `, ${problems} problems` : ''}`}
            >
              <div className="host-top">
                <span className="host-icon">
                  <HostIcon kind={h.kind} />
                </span>
                <HostStatusLabel status={h.status} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="host-name">{h.name}</div>
                <div className="host-meta">
                  {h.ip} · {h.group}
                </div>
              </div>
              <div className="host-stats">
                <div className="host-stat">
                  <span>Latency</span>
                  <strong className="num">{h.latencyMs === null ? '—' : `${h.latencyMs.toFixed(1)} ms`}</strong>
                </div>
                <div className="host-stat">
                  <span>CPU</span>
                  <strong className="num">{h.cpu === null ? '—' : `${Math.round(h.cpu)}%`}</strong>
                  <span className="mini-bar" aria-hidden="true">
                    <i
                      style={
                        {
                          transform: `scaleX(${(h.cpu ?? 0) / 100})`,
                          '--bar-color': cpuColor(h.cpu ?? 0),
                        } as CSSProperties
                      }
                    />
                  </span>
                </div>
              </div>
              {problems > 0 && (
                <span className="host-badge num" aria-hidden="true">
                  {problems}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
