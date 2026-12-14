import { useCallback, useEffect, useState } from 'react'
import { m } from 'motion/react'
import { TriangleExclamationPoint } from 'lucide-react'
import type { DataMode, DataSource, Host, Problem, RangeKey, Severity } from '../data/types'
import { useDashboard } from '../hooks/useDashboard'
import type { ThemePref } from '../hooks/useTheme'
import { HostSheet } from './HostSheet'
import { HostsView } from './HostsView'
import { HostContextChart, NetworkPerformance } from './Metrics'
import { Overview } from './Overview'
import { ProblemSheet } from './ProblemSheet'
import { ProblemsView } from './ProblemsView'
import { ServicesView } from './ServicesView'
import { TopBar } from './TopBar'
import type { View } from './TopBar'

interface Props {
  mode: DataMode
  source: DataSource
  themePref: ThemePref
  onThemeChange: (t: ThemePref) => void
  onModeChange: (m: DataMode) => void
  /** Absent when there is no sign-in (server auth). */
  onSignOut?: () => void
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

/** Problem titles that point at CPU get a CPU chart for context; everything else gets latency. */
function contextPanel(p: Problem) {
  return /cpu/i.test(p.title) ? 'cpu' : /bandwidth|traffic|interface/i.test(p.title) ? 'traffic' : /loss/i.test(p.title) ? 'loss' : 'latency'
}

export function Shell({ mode, source, themePref, onThemeChange, onModeChange, onSignOut }: Props) {
  const [view, setView] = useState<View>('overview')
  const [severityFilter, setSeverityFilter] = useState<Set<Severity>>(new Set())
  const [range, setRange] = useState<RangeKey>('6h')
  const dash = useDashboard(source)
  const snapshot = dash.snapshot
  const tick = snapshot?.fetchedAt ?? 0

  // The staggered entrance plays once, when the first data lands (choreograph: never stagger
  // tab content that's opened many times a day). After that, views just appear.
  const [intro, setIntro] = useState(true)
  const hasData = snapshot !== null
  useEffect(() => {
    if (!hasData || !intro) return
    const t = setTimeout(() => setIntro(false), 1400)
    return () => clearTimeout(t)
  }, [hasData, intro])

  // Sheets keep their last subject while closing, so the exit animation still has content.
  const [problem, setProblem] = useState<Problem | null>(null)
  const [problemOpen, setProblemOpen] = useState(false)
  const [host, setHost] = useState<Host | null>(null)
  const [hostOpen, setHostOpen] = useState(false)

  const openProblem = useCallback((p: Problem) => {
    setHostOpen(false)
    setProblem(p)
    setProblemOpen(true)
  }, [])
  const openHost = useCallback((h: Host) => {
    setProblemOpen(false)
    setHost(h)
    setHostOpen(true)
  }, [])
  const closeProblem = useCallback(() => setProblemOpen(false), [])
  const closeHost = useCallback(() => setHostOpen(false), [])

  // Always show the freshest version of whatever a sheet is about.
  const liveProblem = problem ? (snapshot?.problems.find((p) => p.id === problem.id) ?? null) : null
  const problemHost = problem ? snapshot?.hosts.find((h) => h.id === problem.hostId) : undefined
  const liveHost = host ? (snapshot?.hosts.find((h) => h.id === host.id) ?? host) : null
  const hostProblems = host ? (snapshot?.problems ?? []).filter((p) => p.hostId === host.id) : []

  function goView(v: View) {
    setView(v)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="shell">
      <TopBar
        view={view}
        onViewChange={goView}
        problemCount={snapshot?.problems.length ?? 0}
        mode={mode}
        onModeChange={onModeChange}
        themePref={themePref}
        onThemeChange={onThemeChange}
        lastUpdated={snapshot?.fetchedAt ?? null}
        refreshing={dash.refreshing}
        error={dash.error}
        onRefresh={dash.refresh}
        onSignOut={onSignOut}
      />

      <main className="content" data-intro={intro && hasData ? '' : undefined}>
        {dash.error && (
          <div className="banner glass" role="alert">
            <TriangleExclamationPoint size={18} aria-hidden="true" />
            <p>
              {snapshot ? 'Couldn’t refresh. Showing the last data received.' : 'Couldn’t load data.'}{' '}
              <span className="subtle">{dash.error}</span>
            </p>
            <button type="button" className="btn" onClick={dash.refresh} disabled={dash.refreshing}>
              Retry
            </button>
          </div>
        )}

        {/* Enter-only fade: the new view starts appearing on click, never waits for an exit. */}
        <m.div key={view} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.15, ease: EASE_OUT } }}>
            {view === 'overview' && (
              <Overview
                snapshot={snapshot}
                newProblemIds={dash.newProblemIds}
                onOpenProblem={openProblem}
                onShowSeverity={(sev) => {
                  setSeverityFilter(new Set([sev]))
                  goView('problems')
                }}
                onShowProblems={() => {
                  setSeverityFilter(new Set())
                  goView('problems')
                }}
                onShowHosts={() => goView('hosts')}
                performance={<NetworkPerformance source={source} tick={tick} range={range} onRangeChange={setRange} />}
              />
            )}
            {view === 'problems' && (
              <ProblemsView
                snapshot={snapshot}
                newProblemIds={dash.newProblemIds}
                severityFilter={severityFilter}
                onSeverityFilterChange={setSeverityFilter}
                onOpenProblem={openProblem}
              />
            )}
            {view === 'hosts' && <HostsView snapshot={snapshot} onOpenHost={openHost} />}
            {view === 'services' && <ServicesView snapshot={snapshot} />}
        </m.div>
      </main>

      <ProblemSheet
        open={problemOpen}
        problem={liveProblem ?? problem}
        stillActive={liveProblem !== null || !snapshot}
        host={problemHost}
        onClose={closeProblem}
        onOpenHost={openHost}
        chart={
          problem && problemHost ? (
            <HostContextChart source={source} hostId={problemHost.id} tick={tick} panel={contextPanel(problem)} />
          ) : undefined
        }
      />

      <HostSheet
        open={hostOpen}
        host={liveHost}
        problems={hostProblems}
        source={source}
        tick={tick}
        onClose={closeHost}
        onOpenProblem={openProblem}
      />
    </div>
  )
}
