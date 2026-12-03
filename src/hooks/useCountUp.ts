import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'motion/react'

const EASE_OUT: [number, number, number, number] = [0.23, 1, 0.32, 1]

/**
 * Animates a number toward its target. Counts up from 0 on first appearance, then glides from
 * the current on-screen value when the target changes (interruptible, never restarts from 0).
 */
export function useCountUp(target: number, duration = 0.6): number {
  const reduce = useReducedMotion()
  const [display, setDisplay] = useState(0)
  const current = useRef(0)

  useEffect(() => {
    const controls = animate(current.current, target, {
      duration: reduce ? 0 : duration,
      ease: EASE_OUT,
      onUpdate: (v) => {
        current.current = v
        setDisplay(v)
      },
    })
    return () => controls.stop()
  }, [target, duration, reduce])

  return display
}
