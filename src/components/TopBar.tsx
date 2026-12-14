import { AppWindow, FlaskConical, LayoutDashboard, LogOut, Moon, Radio, Server, Sun, SunMoon, TriangleExclamationPoint } from 'lucide-react'
import { APP_NAME, DEMO_ENABLED } from '../config'
import type { DataMode } from '../data/types'
import type { ThemePref } from '../hooks/useTheme'
import { useNow } from '../hooks/useNow'
import { formatAgo } from '../lib/format'
import { BrandMark } from './BrandMark'
import { Segmented } from './Segmented'

export type View = 'overview' | 'problems' | 'hosts' | 'services'

interface Props {
  view: View
  onViewChange: (v: View) => void
  problemCount: number
  mode: DataMode
  onModeChange: (m: DataMode) => void
  themePref: ThemePref
  onThemeChange: (t: ThemePref) => void
  lastUpdated: number | null
  refreshing: boolean
  error: string | null
  onRefresh: () => void
  onSignOut?: () => void
}

const NEXT_THEME: Record<ThemePref, ThemePref> = { system: 'light', light: 'dark', dark: 'system' }
const THEME_LABEL: Record<ThemePref, string> = { system: 'System', light: 'Light', dark: 'Dark' }

export function TopBar(p: Props) {
  const now = useNow(1000)
  const ThemeIcon = p.themePref === 'light' ? Sun : p.themePref === 'dark' ? Moon : SunMoon

  let statusText = 'Connecting…'
  if (p.error) statusText = 'Connection issue'
  else if (p.lastUpdated) statusText = `Updated ${formatAgo(now - p.lastUpdated)}`

  return (
    <header className="topbar glass">
      <div className="topbar-brand">
        <BrandMark size={30} />
        <span>{APP_NAME}</span>
      </div>

      <nav className="topbar-nav" aria-label="Sections">
        <Segmented
          label="Sections"
          value={p.view}
          onChange={p.onViewChange}
          options={[
            { value: 'overview', label: 'Overview', icon: <LayoutDashboard size={16} aria-hidden="true" /> },
            {
              value: 'problems',
              label: 'Problems',
              icon: <TriangleExclamationPoint size={16} aria-hidden="true" />,
              badge: p.problemCount,
            },
            { value: 'hosts', label: 'Hosts', icon: <Server size={16} aria-hidden="true" /> },
            { value: 'services', label: 'Services', icon: <AppWindow size={16} aria-hidden="true" /> },
          ]}
        />
      </nav>

      <div className="topbar-actions">
        <button
          type="button"
          className={`updated ${p.refreshing ? 'is-refreshing' : ''} ${p.error ? 'is-error' : ''}`}
          onClick={p.onRefresh}
          title={p.error ?? 'Refresh now'}
          aria-label={`${statusText}. Refresh now`}
        >
          <span className="updated-dot" aria-hidden="true" />
          <span className="updated-text num" aria-live="polite">
            {statusText}
          </span>
        </button>

        {DEMO_ENABLED && (
          <Segmented
            size="sm"
            label="Data source"
            value={p.mode}
            onChange={p.onModeChange}
            options={[
              { value: 'demo', label: 'Demo', icon: <FlaskConical size={14} aria-hidden="true" /> },
              { value: 'live', label: 'Live', icon: <Radio size={14} aria-hidden="true" /> },
            ]}
          />
        )}

        <button
          type="button"
          className="icon-btn"
          onClick={() => p.onThemeChange(NEXT_THEME[p.themePref])}
          aria-label={`Theme: ${THEME_LABEL[p.themePref]}. Switch to ${THEME_LABEL[NEXT_THEME[p.themePref]]}`}
          title={`Theme: ${THEME_LABEL[p.themePref]}`}
        >
          <ThemeIcon size={18} aria-hidden="true" />
        </button>

        {p.onSignOut && (
          <button type="button" className="icon-btn" onClick={p.onSignOut} aria-label="Sign out" title="Sign out">
            <LogOut size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  )
}
