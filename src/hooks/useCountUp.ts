import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { easeOut } from '../lib/bezier'

/**
 * Animates a number toward its target. Counts up from 0 on first appearance, then glides from
 * the current on-screen value when the target changes (interruptible, never restarts from 0).
 */
export function useCountUp(target: number, durationMs = 600): number {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(0)
  const current = useRef(0)

  useEffect(() => {
    const from = current.current
    const span = reduce ? 0 : durationMs
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = span === 0 ? 1 : Math.min(1, (now - start) / span)
      const v = from + (target - from) * easeOut(p)
      current.current = v
      setDisplay(v)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs, reduce])

  return display
}
