import { useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent } from 'react'
import type { Point, RangeKey } from '../data/types'
import { useElementWidth } from '../hooks/useElementWidth'
import { formatTick } from '../lib/format'

export interface ChartSeries {
  key: string
  label: string
  color: string
  points: Point[]
}

interface Props {
  series: ChartSeries[]
  range: RangeKey
  format: (v: number) => string
  /** Short labels for the y axis; defaults to `format`. */
  axisFormat?: (v: number) => string
  /** Changing this replays the draw-in (new range or host). Data refreshes do not. */
  revealKey: string
  /** Fixed time window [from, to]. Gaps (an offline host) then read as the line going dark. */
  domain?: [number, number]
  height?: number
  /** Accessible summary of what the chart shows. */
  label: string
}

const PAD = { top: 10, right: 6, bottom: 24, left: 52 }

function niceMax(v: number): number {
  if (!(v > 0)) return 1
  const exp = 10 ** Math.floor(Math.log10(v))
  const f = v / exp
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10
  return nf * exp
}

/** Monotone cubic interpolation (Fritsch–Carlson): smooth, and never overshoots below zero. */
function monotonePath(xs: number[], ys: number[]): string {
  const n = xs.length
  if (n === 0) return ''
  if (n === 1) return `M${xs[0]},${ys[0]}`
  const dx: number[] = []
  const m: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(xs[i + 1] - xs[i])
    m.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1))
  }
  const t: number[] = [m[0]]
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) t.push(0)
    else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      t.push((w1 + w2) / (w1 / m[i - 1] + w2 / m[i]))
    }
  }
  t.push(m[n - 2])
  let d = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += `C${(xs[i] + h).toFixed(1)},${(ys[i] + t[i] * h).toFixed(1)} ${(xs[i + 1] - h).toFixed(1)},${(ys[i + 1] - t[i + 1] * h).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`
  }
  return d
}

export function AreaChart({ series, range, format, axisFormat = format, revealKey, domain, height = 180, label }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const width = useElementWidth(box)
  const gid = useId()
  const [hover, setHover] = useState<number | null>(null)
  // Draw-in plays on a range/host change the user asked for, not on every remount
  // (the first-visit entrance is handled by the [data-intro] CSS hook).
  const [firstKey] = useState(revealKey)

  const geo = useMemo(() => {
    const all = series.flatMap((s) => s.points)
    if (!all.length || width < 40) return null
    const t0 = domain?.[0] ?? Math.min(...all.map((p) => p.t))
    const t1 = domain?.[1] ?? Math.max(...all.map((p) => p.t))
    const vmax = niceMax(Math.max(...all.map((p) => p.v)) * 1.12)
    const iw = width - PAD.left - PAD.right
    const ih = height - PAD.top - PAD.bottom
    const x = (t: number) => PAD.left + (t1 === t0 ? iw / 2 : ((t - t0) / (t1 - t0)) * iw)
    const y = (v: number) => PAD.top + ih - (v / vmax) * ih
    const paths = series.map((s) => {
      const xs = s.points.map((p) => x(p.t))
      const ys = s.points.map((p) => y(p.v))
      const line = monotonePath(xs, ys)
      const area = xs.length ? `${line}L${xs[xs.length - 1].toFixed(1)},${PAD.top + ih}L${xs[0].toFixed(1)},${PAD.top + ih}Z` : ''
      return { key: s.key, color: s.color, line, area }
    })
    const ticksY = [0, vmax / 2, vmax].map((v) => ({ v, y: y(v) }))
    const ticksX = [0, 1, 2, 3].map((k) => {
      const t = t0 + ((t1 - t0) * (k + 0.5)) / 4
      return { t, x: x(t) }
    })
    return { x, y, paths, ticksY, ticksX, iw, ih }
  }, [series, width, height, domain])

  const base = series.find((s) => s.points.length)?.points ?? []

  function onMove(e: PointerEvent<SVGRectElement>) {
    if (!geo || !base.length) return
    const rect = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - rect.left + PAD.left
    // Nearest point by x (points are evenly spaced and sorted).
    let lo = 0
    let hi = base.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (geo.x(base[mid].t) < px) lo = mid
      else hi = mid
    }
    const pick = Math.abs(geo.x(base[lo].t) - px) <= Math.abs(geo.x(base[hi].t) - px) ? lo : hi
    setHover(pick)
  }

  const hoverT = hover !== null ? base[hover]?.t : undefined
  const hoverX = hoverT !== undefined && geo ? geo.x(hoverT) : 0
  const flip = hoverX > width - 180

  return (
    <div className="chart" ref={box} style={{ height }}>
      <svg width={width || '100%'} height={height} role="img" aria-label={label}>
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${gid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity="0.26" />
              <stop offset="1" stopColor={s.color} stopOpacity="0" />
            </linearGradient>
          ))}
        </defs>

        {geo && (
          <>
            <g className="chart-grid">
              {geo.ticksY.map((t) => (
                <line key={t.v} x1={PAD.left} x2={PAD.left + geo.iw} y1={t.y} y2={t.y} />
              ))}
            </g>
            <g className="chart-axis">
              {geo.ticksY.map((t) => (
                <text key={t.v} x={PAD.left - 8} y={t.y + 4} textAnchor="end">
                  {axisFormat(t.v)}
                </text>
              ))}
              {geo.ticksX.map((t) => (
                <text key={t.t} x={t.x} y={height - 6} textAnchor="middle">
                  {formatTick(t.t, range)}
                </text>
              ))}
            </g>

            <g className={`chart-plot ${revealKey !== firstKey ? "is-revealing" : ""}`} key={revealKey}>
              {geo.paths.map((p) => (
                <path key={`a-${p.key}`} d={p.area} fill={`url(#${gid}-${p.key})`} />
              ))}
              {geo.paths.map((p) => (
                <path
                  key={`l-${p.key}`}
                  d={p.line}
                  fill="none"
                  stroke={p.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
            </g>

            {hoverT !== undefined && (
              <g aria-hidden="true">
                <line className="chart-cursor" x1={hoverX} x2={hoverX} y1={PAD.top} y2={PAD.top + geo.ih} />
                {series.map((s) => {
                  const pt = s.points.find((p) => p.t === hoverT)
                  return pt ? (
                    <circle
                      key={s.key}
                      cx={hoverX}
                      cy={geo.y(pt.v)}
                      r="4"
                      fill="var(--glass-solid)"
                      stroke={s.color}
                      strokeWidth="2"
                    />
                  ) : null
                })}
              </g>
            )}

            <rect
              x={PAD.left}
              y={0}
              width={geo.iw}
              height={height}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </>
        )}
      </svg>

      {!geo && width >= 40 && <div className="chart-empty">No data for this time range</div>}

      {hoverT !== undefined && (
        <div
          className="chart-tooltip glass-strong"
          style={{ transform: `translate(${flip ? hoverX - 12 : hoverX + 12}px, 4px) translateX(${flip ? '-100%' : '0'})` }}
        >
          <time className="num">{new Date(hoverT).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
          {series.map((s) => {
            const pt = s.points.find((p) => p.t === hoverT)
            return pt ? (
              <div key={s.key}>
                <span>
                  <i style={{ '--c': s.color } as CSSProperties} />
                  {s.label}
                </span>
                <strong className="num">{format(pt.v)}</strong>
              </div>
            ) : null
          })}
        </div>
      )}
    </div>
  )
}
