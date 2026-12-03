import { useEffect, useState } from 'react'
import type { DataSource, MetricSet, RangeKey } from '../data/types'

interface MetricsState {
  /** Which request the data belongs to, so the chart can replay its reveal on a range change. */
  key: string
  data: MetricSet
  /** When the data was fetched: the right edge of the chart's time axis. */
  fetchedAt: number
}

/**
 * Loads time series for a host (or the whole network). Previous data stays on screen while the
 * next request is in flight, so charts never collapse to a spinner and the layout never moves.
 * `tick` re-fetches when the dashboard refreshes.
 */
export function useMetrics(source: DataSource, hostId: string | null, range: RangeKey, tick: number) {
  const [state, setState] = useState<MetricsState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const key = `${hostId ?? 'network'}:${range}`

  useEffect(() => {
    let cancelled = false
    source
      .metrics(hostId, range)
      .then((data) => {
        if (cancelled) return
        setState({ key, data, fetchedAt: Date.now() })
        setError(null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [source, hostId, range, tick, key])

  return {
    data: state?.data ?? null,
    /** Key of the data currently shown. */
    dataKey: state?.key ?? null,
    fetchedAt: state?.fetchedAt ?? 0,
    loading: state?.key !== key,
    error,
  }
}
