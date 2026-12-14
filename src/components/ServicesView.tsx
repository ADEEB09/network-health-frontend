import { useMemo, useState } from 'react'
import { AppWindow, Search } from 'lucide-react'
import type { HostStatus, Service, Snapshot } from '../data/types'
import { stagger } from '../lib/stagger'
import { Skeleton, StatusDot } from './bits'
import { Segmented } from './Segmented'

type StatusFilter = 'all' | HostStatus

interface Props {
  snapshot: Snapshot | null
}

const STATUS_RANK: Record<HostStatus, number> = { down: 0, unknown: 1, up: 2 }
const STATUS_TEXT: Record<HostStatus, string> = { up: 'Up', down: 'Down', unknown: 'Not checked yet' }

interface Machine {
  hostId: string
  hostName: string
  ip: string
  services: Service[]
  /** Worst status among its services: what the card is coloured by. */
  status: HostStatus
}

function formatResponse(s: Service): string {
  if (s.status === 'down') return 'No answer'
  if (s.responseMs === null) return '—'
  return `${s.responseMs.toFixed(s.responseMs >= 10 ? 0 : 1)} ms`
}

/** Software found on each machine by discovery, with its latest check. */
export function ServicesView({ snapshot }: Props) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StatusFilter>('all')

  const all = useMemo(() => snapshot?.services ?? [], [snapshot])
  const count = (s: HostStatus) => all.filter((x) => x.status === s).length

  const q = query.trim().toLowerCase()
  const machines = useMemo(() => {
    const visible = all
      .filter((s) => status === 'all' || s.status === status)
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.hostName.toLowerCase().includes(q) ||
          s.ip.includes(q) ||
          String(s.port) === q,
      )
    const byHost = new Map<string, Machine>()
    for (const s of visible) {
      const m = byHost.get(s.hostId) ?? { hostId: s.hostId, hostName: s.hostName, ip: s.ip, services: [], status: 'up' }
      m.services.push(s)
      if (STATUS_RANK[s.status] < STATUS_RANK[m.status]) m.status = s.status
      byHost.set(s.hostId, m)
    }
    for (const m of byHost.values()) {
      m.services.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.port - b.port)
    }
    return [...byHost.values()].sort(
      (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || a.hostName.localeCompare(b.hostName),
    )
  }, [all, status, q])

  return (
    <div>
      <div className="section-head">
        <div>
          <p className="eyebrow">Services</p>
          <h1 className="display">
            {snapshot ? (
              <>
                <span className="num">{count('up')}</span> of <span className="num">{all.length}</span> up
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
            { value: 'all', label: `All ${all.length}` },
            { value: 'up', label: `Up ${count('up')}` },
            { value: 'down', label: `Down ${count('down')}` },
            { value: 'unknown', label: `Not checked ${count('unknown')}` },
          ]}
        />
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Search services</span>
          <input
            type="search"
            placeholder="Search software, machine, IP or port"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      {!snapshot && (
        <div className="host-grid" aria-busy="true" aria-label="Loading services">
          {Array.from({ length: 6 }, (_, n) => (
            <div key={n} className="host-card glass">
              <Skeleton w="60%" h={16} />
              <Skeleton w="100%" h={60} />
            </div>
          ))}
        </div>
      )}

      {snapshot && all.length === 0 && (
        <div className="empty glass card">
          <AppWindow size={28} aria-hidden="true" style={{ color: 'var(--text-3)' }} />
          <p>No software found yet</p>
          <p className="muted">
            Discovery looks for software on each scan of the network. What it finds appears here after the next scan.
          </p>
        </div>
      )}

      {snapshot && all.length > 0 && machines.length === 0 && (
        <div className="empty glass card">
          <AppWindow size={28} aria-hidden="true" style={{ color: 'var(--text-3)' }} />
          <p className="muted">No services match these filters</p>
        </div>
      )}

      <div className="host-grid svc-grid stagger">
        {machines.map((m, n) => (
          <section
            key={m.hostId}
            className="host-card glass svc-card"
            data-status={m.status}
            style={stagger(n)}
            aria-label={`${m.hostName}, ${m.services.length} services`}
          >
            <div style={{ minWidth: 0 }}>
              <div className="host-name">{m.hostName}</div>
              {/* Discovered machines are often named by their IP: don't say it twice. */}
              {m.ip && m.ip !== m.hostName && <div className="host-meta">{m.ip}</div>}
            </div>
            <ul className="svc-list">
              {m.services.map((s) => (
                <li key={s.id} className="svc-row" data-status={s.status}>
                  <StatusDot status={s.status} />
                  <span className="svc-name" title={`${s.name}: ${STATUS_TEXT[s.status]}`}>
                    {s.name}
                    <span className="visually-hidden">, {STATUS_TEXT[s.status]}</span>
                  </span>
                  <span className="svc-port num">:{s.port}</span>
                  <span className="svc-time num">{formatResponse(s)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
