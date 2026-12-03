import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import type { Host, Problem } from '../data/types'
import { useNow } from '../hooks/useNow'
import { formatDateTime, formatDuration } from '../lib/format'
import { SEVERITY_NAMES } from '../lib/severity'
import { HostStatusLabel, SeverityBadge } from './bits'
import { Sheet } from './Sheet'

interface Props {
  open: boolean
  problem: Problem | null
  host: Host | undefined
  /** False once the problem has cleared while the sheet was open. */
  stillActive: boolean
  onClose: () => void
  onOpenHost: (host: Host) => void
  /** Context chart for the affected host. */
  chart?: ReactNode
}

export function ProblemSheet({ open, problem, host, stillActive, onClose, onOpenHost, chart }: Props) {
  const now = useNow(1000)
  if (!problem) return null
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label={`Problem: ${problem.title}`}
      header={
        <>
          <SeverityBadge severity={problem.severity} />
          <h2 className="sheet-title">{problem.title}</h2>
          <p className="subtle" style={{ margin: '4px 0 0' }}>
            {stillActive ? 'Active' : 'Resolved while you were viewing it'} · on {problem.hostName}
          </p>
        </>
      }
    >
      <dl className="facts">
        <div className="fact">
          <dt>Started</dt>
          <dd className="num">{formatDateTime(problem.since)}</dd>
        </div>
        <div className="fact">
          <dt>Duration</dt>
          <dd className="num">{formatDuration(now - problem.since)}</dd>
        </div>
        <div className="fact">
          <dt>Severity</dt>
          <dd>{SEVERITY_NAMES[problem.severity]}</dd>
        </div>
        <div className="fact">
          <dt>Acknowledged</dt>
          <dd>{problem.acknowledged ? 'Yes' : 'Not yet'}</dd>
        </div>
        <div className="fact">
          <dt>Host</dt>
          <dd>{problem.hostName}</dd>
        </div>
        <div className="fact">
          <dt>Host status</dt>
          <dd>{host ? <HostStatusLabel status={host.status} /> : '—'}</dd>
        </div>
      </dl>

      {chart}

      {host && (
        <button type="button" className="btn" onClick={() => onOpenHost(host)} style={{ justifySelf: 'start' }}>
          View {host.name} <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    </Sheet>
  )
}
