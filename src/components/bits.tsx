import type { CSSProperties } from 'react'
import { Boxes, EthernetPort, Network, Router, Server, ShieldCheck, Wifi } from 'lucide-react'
import type { HostKind, HostStatus, Severity } from '../data/types'
import { useCountUp } from '../hooks/useCountUp'
import { SEVERITY_NAMES } from '../lib/severity'

export function SeverityBadge({ severity, isNew = false }: { severity: Severity; isNew?: boolean }) {
  return (
    <span className={`sev-badge sev-${severity} ${isNew ? 'is-new' : ''}`}>
      <span className="sev-dot" aria-hidden="true" />
      {SEVERITY_NAMES[severity]}
    </span>
  )
}

const STATUS_LABEL: Record<HostStatus, string> = { up: 'Online', down: 'Offline', unknown: 'Unknown' }

export function StatusDot({ status }: { status: HostStatus }) {
  return <span className={`status-dot ${status}`} aria-hidden="true" />
}

export function HostStatusLabel({ status }: { status: HostStatus }) {
  return (
    <span className={`host-status ${status}`}>
      <StatusDot status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

const KIND_ICON: Record<HostKind, typeof Server> = {
  core: Network,
  access: EthernetPort,
  firewall: ShieldCheck,
  router: Router,
  server: Server,
  ap: Wifi,
  other: Boxes,
}

export function HostIcon({ kind, size = 18 }: { kind: HostKind; size?: number }) {
  const Icon = KIND_ICON[kind]
  return <Icon size={size} aria-hidden="true" />
}

/** Counts up the first time it appears in a session, then glides between values. */
export function CountUp({ id, value, decimals = 0 }: { id: string; value: number; decimals?: number }) {
  const shown = useCountUp(value, id)
  return <span className="num">{shown.toFixed(decimals)}</span>
}

export function Skeleton({ w = '100%', h = 16, r, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <span className="skeleton" aria-hidden="true" style={{ display: 'block', width: w, height: h, borderRadius: r, ...style }} />
}
