import { useCallback, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { TriangleExclamationPoint } from 'lucide-react'
import type { DataMode, DataSource, Host, Problem, Severity } from '../data/types'
import { useDashboard } from '../hooks/useDashboard'
import type { ThemePref } from '../hooks/useTheme'
import { Overview } from './Overview'
import { ProblemSheet } from './ProblemSheet'
import { ProblemsView } from './ProblemsView'
import { TopBar } from './TopBar'
import type { View } from './TopBar'

interface Props {
  mode: DataMode
  source: DataSource
  themePref: ThemePref
  onThemeChange: (t: ThemePref) => void
  onModeChange: (m: DataMode) => void
  onSignOut: () => void
}

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

export function Shell({ mode, source, themePref, onThemeChange, onModeChange, onSignOut }: Props) {
  const [view, setView] = useState<View>('overview')
  const [severityFilter, setSeverityFilter] = useState<Set<Severity>>(new Set())
  const dash = useDashboard(source)
  const reduce = useReducedMotion()
  const snapshot = dash.snapshot

  // Sheets keep their last subject while closing, so the exit animation has content.
  const [problem, setProblem] = useState<Problem | null>(null)
  const [problemOpen, setProblemOpen] = useState(false)

  const openProblem = useCallback((p: Problem) => {
    setProblem(p)
    setProblemOpen(true)
  }, [])
  const closeProblem = useCallback(() => setProblemOpen(false), [])

  const openHost = useCallback((_host: Host) => {
    setProblemOpen(false)
    setView('hosts')
  }, [])

  const liveProblem = problem ? (snapshot?.problems.find((p) => p.id === problem.id) ?? null) : null
  const problemHost = problem ? snapshot?.hosts.find((h) => h.id === problem.hostId) : undefined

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

      <main className="content">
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

        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
            exit={{ opacity: 0, y: reduce ? 0 : -4, transition: { duration: 0.14, ease: EASE_OUT } }}
          >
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
            {view === 'hosts' && (
              <section className="card glass" style={{ padding: 32 }}>
                <p className="muted">Hosts arrive in the next stage.</p>
              </section>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <ProblemSheet
        open={problemOpen}
        problem={liveProblem ?? problem}
        stillActive={liveProblem !== null || !snapshot}
        host={problemHost}
        onClose={closeProblem}
        onOpenHost={openHost}
      />
    </div>
  )
}
