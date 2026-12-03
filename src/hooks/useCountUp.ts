import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { easeOut } from '../lib/bezier'

// Last value shown per counter, for the session. Coming back to a view resumes from here
// instead of counting up from 0 again (that delight is for the first appearance only).
const lastShown = new Map<string, number>()

/**
 * Animates a number toward its target: counts up from 0 the first time a counter appears,
 * then glides from the current on-screen value when the target changes. Interruptible.
 */
export function useCountUp(target: number, id: string, durationMs = 600): number {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(() => lastShown.get(id) ?? 0)
  const current = useRef(display)

  useEffect(() => {
    const from = current.current
    const span = reduce || from === target ? 0 : durationMs
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = span === 0 ? 1 : Math.min(1, (now - start) / span)
      const v = from + (target - from) * easeOut(p)
      current.current = v
      lastShown.set(id, v)
      setDisplay(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, id, durationMs, reduce])

  return display
}
