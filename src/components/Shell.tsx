import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { DataMode, DataSource } from '../data/types'
import { useDashboard } from '../hooks/useDashboard'
import type { ThemePref } from '../hooks/useTheme'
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

export function Shell({ mode, source, themePref, onThemeChange, onModeChange, onSignOut }: Props) {
  const [view, setView] = useState<View>('overview')
  const dash = useDashboard(source)
  const reduce = useReducedMotion()

  return (
    <div className="shell">
      <TopBar
        view={view}
        onViewChange={setView}
        problemCount={dash.snapshot?.problems.length ?? 0}
        mode={mode}
        onModeChange={onModeChange}
        themePref={themePref}
        onThemeChange={onThemeChange}
        lastUpdated={dash.snapshot?.fetchedAt ?? null}
        refreshing={dash.refreshing}
        error={dash.error}
        onRefresh={dash.refresh}
        onSignOut={onSignOut}
      />

      <main className="content">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.22, ease: [0.23, 1, 0.32, 1] } }}
            exit={{ opacity: 0, y: reduce ? 0 : -4, transition: { duration: 0.14, ease: [0.23, 1, 0.32, 1] } }}
          >
            <section className="card glass" style={{ padding: 32 }}>
              <h2 className="section-title">{view}</h2>
              <p className="muted">
                {dash.snapshot
                  ? `${dash.snapshot.hosts.length} hosts, ${dash.snapshot.problems.length} problems loaded.`
                  : 'Loading…'}
              </p>
            </section>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  )
}
