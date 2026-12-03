/** Product mark: a pulse line on a flat accent tile. One solid colour, no gradient. */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="brand-mark">
      <rect width="32" height="32" rx="8" className="brand-mark-tile" />
      <path
        d="M6 17h4.5l2.5-6 4 11 3-8 1.8 3H26"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
