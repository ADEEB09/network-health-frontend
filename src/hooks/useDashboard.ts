import { useCallback, useEffect, useRef, useState } from 'react'
import { REFRESH_MS } from '../config'
import type { DataSource, Snapshot } from '../data/types'

interface DashboardState {
  snapshot: Snapshot | null
  error: string | null
  refreshing: boolean
  /** Problem ids that appeared in the latest refresh (not on first load). */
  newProblemIds: ReadonlySet<string>
}

const EMPTY: ReadonlySet<string> = new Set()

/**
 * Polls the source every REFRESH_MS. Keeps the last good snapshot on screen when a refresh
 * fails, skips work while the tab is hidden, and catches up as soon as it is visible again.
 */
export function useDashboard(source: DataSource) {
  const [state, setState] = useState<DashboardState>({
    snapshot: null,
    error: null,
    refreshing: false,
    newProblemIds: EMPTY,
  })
  const seen = useRef<Set<string> | null>(null)
  const inFlight = useRef(false)

  const refresh = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setState((s) => ({ ...s, refreshing: true }))
    try {
      const snap = await source.snapshot()
      const prev = seen.current
      const fresh = prev ? snap.problems.filter((p) => !prev.has(p.id)).map((p) => p.id) : []
      seen.current = new Set(snap.problems.map((p) => p.id))
      setState({
        snapshot: snap,
        error: null,
        refreshing: false,
        newProblemIds: fresh.length ? new Set(fresh) : EMPTY,
      })
    } catch (err) {
      setState((s) => ({ ...s, refreshing: false, error: err instanceof Error ? err.message : String(err) }))
    } finally {
      inFlight.current = false
    }
  }, [source])

  useEffect(() => {
    const first = setTimeout(refresh, 0)
    const timer = setInterval(() => {
      if (!document.hidden) refresh()
    }, REFRESH_MS)
    const onVisible = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  return { ...state, refresh }
}
