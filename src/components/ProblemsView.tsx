import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Check, ChevronRight, CircleCheck, Search } from 'lucide-react'
import type { Problem, Severity, Snapshot } from '../data/types'
import { useNow } from '../hooks/useNow'
import { formatDateTime, formatDuration } from '../lib/format'
import { SEVERITY_NAMES, SEVERITY_ORDER } from '../lib/severity'
import { HostIcon, SeverityBadge, Skeleton } from './bits'
import { Segmented } from './Segmented'

type SortKey = 'severity' | 'newest' | 'longest'

interface Props {
  snapshot: Snapshot | null
  newProblemIds: ReadonlySet<string>
  severityFilter: ReadonlySet<Severity>
  onSeverityFilterChange: (next: Set<Severity>) => void
  onOpenProblem: (p: Problem) => void
}

const SORTERS: Record<SortKey, (a: Problem, b: Problem) => number> = {
  severity: (a, b) => b.severity - a.severity || b.since - a.since,
  newest: (a, b) => b.since - a.since,
  longest: (a, b) => a.since - b.since,
}

export function ProblemsView({ snapshot, newProblemIds, severityFilter, onSeverityFilterChange, onOpenProblem }: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('severity')
  const now = useNow(30_000)

  const problems = useMemo(() => snapshot?.problems ?? [], [snapshot])
  const hostKind = useMemo(() => new Map(snapshot?.hosts.map((h) => [h.id, h.kind]) ?? []), [snapshot])
  const counts = useMemo(() => {
    const c = [0, 0, 0, 0, 0, 0]
    for (const p of problems) c[p.severity]++
    return c
  }, [problems])

  const q = query.trim().toLowerCase()
  const visible = problems
    .filter((p) => severityFilter.size === 0 || severityFilter.has(p.severity))
    .filter((p) => !q || p.title.toLowerCase().includes(q) || p.hostName.toLowerCase().includes(q))
    .sort(SORTERS[sort])

  function toggle(sev: Severity) {
    const next = new Set(severityFilter)
    if (next.has(sev)) next.delete(sev)
    else next.add(sev)
    onSeverityFilterChange(next)
  }

  const filtered = severityFilter.size > 0 || q !== ''

  return (
    <div>
      <div className="section-head">
        <div>
          <p className="eyebrow">Problems</p>
          <h1 className="display">
            {snapshot ? (
              <>
                <span className="num">{problems.length}</span> active
              </>
            ) : (
              'Loading…'
            )}
          </h1>
        </div>
        <Segmented
          size="sm"
          label="Sort problems"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'severity', label: 'Severity' },
            { value: 'newest', label: 'Newest' },
            { value: 'longest', label: 'Longest' },
          ]}
        />
      </div>

      <div className="toolbar">
        <label className="search">
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Search problems</span>
          <input
            type="search"
            placeholder="Search problems or hosts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="chips" role="group" aria-label="Filter by severity">
          <button
            type="button"
            className="chip"
            aria-pressed={severityFilter.size === 0}
            onClick={() => onSeverityFilterChange(new Set())}
          >
            All <span className="num">{problems.length}</span>
          </button>
          {SEVERITY_ORDER.map((sev) => (
            <button
              key={sev}
              type="button"
              className={`chip sev-${sev}`}
              aria-pressed={severityFilter.has(sev)}
              onClick={() => toggle(sev)}
            >
              <span className="sev-dot" aria-hidden="true" />
              {SEVERITY_NAMES[sev]} <span className="num">{counts[sev]}</span>
            </button>
          ))}
        </div>
      </div>

      <section className="list glass" aria-label="Problem list">
        <div className="list-head" aria-hidden="true">
          <span>Severity</span>
          <span>Problem</span>
          <span>Host</span>
          <span>Duration</span>
          <span />
        </div>

        {!snapshot &&
          Array.from({ length: 6 }, (_, n) => (
            <div key={n} className="row-btn" aria-hidden="true">
              <Skeleton w={88} h={24} r={12} />
              <Skeleton w="70%" h={16} />
              <Skeleton w="60%" h={14} />
              <Skeleton w={56} h={14} />
              <span />
            </div>
          ))}

        {snapshot && visible.length === 0 && (
          <div className="empty">
            <CircleCheck size={28} aria-hidden="true" />
            <p className="muted">
              {filtered ? 'No problems match these filters.' : 'No active problems. Everything is running smoothly.'}
            </p>
            {filtered && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setQuery('')
                  onSeverityFilterChange(new Set())
                }}
              >
                Clear filters
              </button>
            )}
          </div>
        )}

        <div className="stagger">
          {visible.map((p, n) => (
            <button
              key={p.id}
              type="button"
              className="row-btn"
              style={{ '--i': Math.min(n, 12) } as CSSProperties}
              onClick={() => onOpenProblem(p)}
            >
              <span>
                <SeverityBadge severity={p.severity} isNew={newProblemIds.has(p.id)} />
              </span>
              <span className="row-title" title={p.title}>
                {p.title}
              </span>
              <span className="row-host">
                <HostIcon kind={hostKind.get(p.hostId) ?? 'other'} size={14} />
                {p.hostName}
                {p.acknowledged && (
                  <span className="ack">
                    <Check size={13} aria-hidden="true" /> Ack
                  </span>
                )}
              </span>
              <span className="row-time num" title={`Since ${formatDateTime(p.since)}`}>
                {formatDuration(now - p.since)}
              </span>
              <ChevronRight size={16} className="row-chevron" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
