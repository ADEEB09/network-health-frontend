import type { CSSProperties } from 'react'

/**
 * Entrance delay for the n-th item of a group. Gaps shrink as the group goes on (an eased
 * stagger reads as a wave; equal gaps read as a metronome), and the whole group lands
 * within 300ms so nobody waits for item 20.
 */
export function stagger(n: number): CSSProperties {
  const ms = Math.min(300, Math.round(55 * Math.pow(n, 0.7)))
  return { '--d': `${ms}ms` } as CSSProperties
}
