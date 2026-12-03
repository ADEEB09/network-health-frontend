import type { CSSProperties, ReactNode } from 'react'
import {
  ChevronRight,
  CircleCheck,
  CircleX,
  Gauge,
  OctagonExclamationPoint,
  ShieldCheck,
  TriangleExclamationPoint,
} from 'lucide-react'
import type { Problem, Severity, Snapshot } from '../data/types'
import { useNow } from '../hooks/useNow'
import { formatDuration } from '../lib/format'
import { headline, STATUS_LABEL, summarize } from '../lib/health'
import type { HealthSummary } from '../lib/health'
import { SEVERITY_NAMES, SEVERITY_ORDER } from '../lib/severity'
import { CountUp, SeverityBadge, Skeleton } from './bits'
import { stagger } from '../lib/stagger'

interface Props {
  snapshot: Snapshot | null
  newProblemIds: ReadonlySet<string>
  onOpenProblem: (p: Problem) => void
  onShowSeverity: (s: Severity) => void
  onShowProblems: () => void
  onShowHosts: () => void
  /** Network performance section (charts), rendered below the summary. */
  performance?: ReactNode
}

const i = stagger

const SUBTITLE = {
  healthy: 'Every monitored device is responding normally.',
  degraded: 'Most of the network is healthy. A few devices need a look.',
  critical: 'Critical issues are affecting the network right now.',
}

export function Overview(p: Props) {
  if (!p.snapshot) return <OverviewSkeleton />
  const s = summarize(p.snapshot)
  return (
    <div>
      <div className="overview-grid stagger">
        <HealthHero s={s} style={i(0)} />
        <div className="tiles" style={i(1)}>
          <Tile
            label="Hosts online"
            icon={<CircleCheck size={16} />}
            color="var(--ok)"
            value={<CountUp id="tile-up" value={s.up} />}
            suffix={`/ ${s.total}`}
            onClick={p.onShowHosts}
          />
          <Tile label="Offline" icon={<CircleX size={16} />} color="var(--bad)" value={<CountUp id="tile-down" value={s.down} />} onClick={p.onShowHosts} />
          <Tile
            label="Active problems"
            icon={<TriangleExclamationPoint size={16} />}
            color="var(--warn)"
            value={<CountUp id="tile-problems" value={s.problems} />}
            onClick={p.onShowProblems}
          />
          <Tile
            label="Avg. latency"
            icon={<Gauge size={16} />}
            color="var(--accent)"
            value={s.avgLatencyMs === null ? '—' : <CountUp id="tile-latency" value={s.avgLatencyMs} decimals={1} />}
            suffix={s.avgLatencyMs === null ? undefined : 'ms'}
          />
        </div>
      </div>

      <div className="split section stagger">
        <section className="card glass" style={i(2)} aria-labelledby="sev-title">
          <div className="card-head">
            <h2 className="card-title" id="sev-title">
              <OctagonExclamationPoint size={16} aria-hidden="true" />
              Problems by severity
            </h2>
          </div>
          <Breakdown counts={s.bySeverity} onPick={p.onShowSeverity} />
        </section>

        <section className="card glass" style={i(3)} aria-labelledby="recent-title">
          <div className="card-head">
            <h2 className="card-title" id="recent-title">
              <TriangleExclamationPoint size={16} aria-hidden="true" />
              Needs attention
            </h2>
            <button type="button" className="link-btn" onClick={p.onShowProblems}>
              View all <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
          <RecentProblems problems={p.snapshot.problems} newIds={p.newProblemIds} onOpen={p.onOpenProblem} />
        </section>
      </div>

      {p.performance}
    </div>
  )
}

function HealthHero({ s, style }: { s: HealthSummary; style?: CSSProperties }) {
  const r = 74
  const c = 2 * Math.PI * r
  const offset = c * (1 - s.score / 100)
  const Icon = s.status === 'healthy' ? ShieldCheck : s.status === 'degraded' ? TriangleExclamationPoint : OctagonExclamationPoint
  return (
    <section className="hero glass-strong" data-status={s.status} style={style} aria-labelledby="hero-title">
      <div className="hero-main">
        <span className="status-pill">
          <Icon size={15} aria-hidden="true" />
          {STATUS_LABEL[s.status]}
        </span>
        <h1 className="display" id="hero-title">
          {headline(s)}
        </h1>
        <p className="muted">{SUBTITLE[s.status]}</p>
        <div className="hero-counts">
          <div className="hero-count">
            <strong>
              <CountUp id="hero-up" value={s.up} />
            </strong>
            <span>
              <span className="status-dot up" aria-hidden="true" /> Online
            </span>
          </div>
          <div className="hero-count">
            <strong>
              <CountUp id="hero-down" value={s.down} />
            </strong>
            <span>
              <span className="status-dot down" aria-hidden="true" /> Offline
            </span>
          </div>
          <div className="hero-count">
            <strong>
              <CountUp id="hero-unknown" value={s.unknown} />
            </strong>
            <span>
              <span className="status-dot unknown" aria-hidden="true" /> Unknown
            </span>
          </div>
        </div>
      </div>

      <div className="ring" role="img" aria-label={`Health score ${s.score} out of 100`}>
        <svg viewBox="0 0 168 168" width="100%" height="100%" aria-hidden="true">
          <circle className="ring-track" cx="84" cy="84" r={r} fill="none" strokeWidth="12" />
          <circle
            className="ring-value"
            cx="84"
            cy="84"
            r={r}
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
            style={{ '--ring-c': c } as CSSProperties}
          />
        </svg>
        <div className="ring-label">
          <strong>
            <CountUp id="hero-score" value={s.score} />
          </strong>
          <span>Health score</span>
        </div>
      </div>
    </section>
  )
}

function Tile(props: {
  label: string
  icon: ReactNode
  color: string
  value: ReactNode
  suffix?: string
  onClick?: () => void
}) {
  const body = (
    <>
      <span className="tile-label">
        <span className="tile-icon" aria-hidden="true">
          {props.icon}
        </span>
        {props.label}
      </span>
      <span className="tile-value">
        {props.value}
        {props.suffix && <small>{props.suffix}</small>}
      </span>
    </>
  )
  const style = { '--tile-color': props.color } as CSSProperties
  return props.onClick ? (
    <button type="button" className="tile tile-btn glass" style={style} onClick={props.onClick}>
      {body}
    </button>
  ) : (
    <div className="tile glass" style={style}>
      {body}
    </div>
  )
}

function Breakdown({ counts, onPick }: { counts: number[]; onPick: (s: Severity) => void }) {
  const max = Math.max(1, ...counts)
  return (
    <div className="breakdown">
      {SEVERITY_ORDER.map((sev) => (
        <button
          key={sev}
          type="button"
          className={`breakdown-row sev-${sev}`}
          onClick={() => onPick(sev)}
          aria-label={`${SEVERITY_NAMES[sev]}: ${counts[sev]} problems. Show them`}
        >
          <span className="breakdown-name">
            <span className="sev-dot" aria-hidden="true" />
            {SEVERITY_NAMES[sev]}
          </span>
          <span className="bar" aria-hidden="true">
            <span
              className="bar-fill"
              style={{ display: 'block', transform: `scaleX(${counts[sev] / max})`, '--bar-color': 'var(--c)' } as CSSProperties}
            />
          </span>
          <span className="breakdown-count num">{counts[sev]}</span>
        </button>
      ))}
    </div>
  )
}

function RecentProblems({
  problems,
  newIds,
  onOpen,
}: {
  problems: Problem[]
  newIds: ReadonlySet<string>
  onOpen: (p: Problem) => void
}) {
  const now = useNow(30_000)
  const top = [...problems].sort((a, b) => b.severity - a.severity || b.since - a.since).slice(0, 5)
  if (!top.length) {
    return (
      <div className="empty">
        <CircleCheck size={28} aria-hidden="true" />
        <p className="muted">No active problems. Everything is running smoothly.</p>
      </div>
    )
  }
  return (
    <div className="mini-list">
      {top.map((pr) => (
        <button key={pr.id} type="button" className="mini-item" onClick={() => onOpen(pr)}>
          <SeverityBadge severity={pr.severity} isNew={newIds.has(pr.id)} />
          <span>
            <strong style={{ fontWeight: 600 }}>{pr.title}</strong>
            <span className="subtle"> · {pr.hostName}</span>
          </span>
          <span className="subtle num">{formatDuration(now - pr.since)}</span>
        </button>
      ))}
    </div>
  )
}

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview">
      <div className="overview-grid">
        <div className="hero glass-strong">
          <div className="hero-main">
            <Skeleton w={110} h={30} r={15} />
            <Skeleton w="80%" h={40} />
            <Skeleton w="60%" h={18} />
            <Skeleton w={260} h={44} />
          </div>
          <Skeleton w={168} h={168} r={84} />
        </div>
        <div className="tiles">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="tile glass">
              <Skeleton w="60%" h={28} />
              <Skeleton w="40%" h={32} />
            </div>
          ))}
        </div>
      </div>
      <div className="split section">
        <div className="card glass" style={{ minHeight: 300 }}>
          <Skeleton w="45%" h={20} />
        </div>
        <div className="card glass" style={{ minHeight: 300 }}>
          <Skeleton w="35%" h={20} />
        </div>
      </div>
    </div>
  )
}
