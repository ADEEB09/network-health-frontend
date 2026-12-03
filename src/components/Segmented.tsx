import type { ReactNode } from 'react'

export interface SegmentOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  badge?: number
}

interface Props<T extends string> {
  options: SegmentOption<T>[]
  value: T
  onChange: (value: T) => void
  label: string
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Apple-style segmented control. Segments are equal width, so the selection pill moves with a
 * pure transform (translateX by its own width) — no layout work while it slides.
 */
export function Segmented<T extends string>({ options, value, onChange, label, size = 'md', className }: Props<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`segmented segmented-${size} ${className ?? ''}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        className="segmented-thumb"
        aria-hidden="true"
        style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className="segmented-item"
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          <span>{o.label}</span>
          {o.badge !== undefined && o.badge > 0 && (
            // Keyed by value: a changed count re-mounts and pops in.
            <span key={o.badge} className="segmented-badge num">
              {o.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}
