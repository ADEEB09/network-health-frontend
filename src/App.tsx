import { useEffect, useState } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import './App.css'
import { DEFAULT_MODE, DEMO_ENABLED, STORAGE_KEYS } from './config'
import { getSource } from './data/source'
import type { DataMode } from './data/types'
import { useTheme } from './hooks/useTheme'
import { isLoggedIn, onSessionExpired } from './zabbix'
import { Login } from './components/Login'
import { Shell } from './components/Shell'

const DEMO_SESSION = 'nh.demo-session'

function readMode(): DataMode {
  if (!DEMO_ENABLED) return 'live'
  const saved = localStorage.getItem(STORAGE_KEYS.mode)
  return saved === 'live' || saved === 'demo' ? saved : DEFAULT_MODE
}

export default function App() {
  const theme = useTheme()
  const reduce = useReducedMotion()
  const [mode, setModeState] = useState<DataMode>(readMode)
  const [signedIn, setSignedIn] = useState<Record<DataMode, boolean>>(() => ({
    // Demo has no real session; remember it for the tab so a reload stays on the dashboard.
    demo: sessionStorage.getItem(DEMO_SESSION) === '1',
    // A Live session token survives reloads (sessionStorage, see zabbix.ts).
    live: isLoggedIn(),
  }))
  const [notice, setNotice] = useState<string | null>(null)

  // The server rejected our token (expired or revoked): back to sign-in, and say why.
  useEffect(
    () =>
      onSessionExpired(() => {
        setSignedIn((s) => ({ ...s, live: false }))
        setNotice('Your session has expired. Please sign in again.')
      }),
    [],
  )

  function setMode(next: DataMode) {
    setModeState(next)
    localStorage.setItem(STORAGE_KEYS.mode, next)
  }

  function markSignedIn(m: DataMode, value: boolean) {
    setSignedIn((s) => ({ ...s, [m]: value }))
    if (m === 'demo') {
      if (value) sessionStorage.setItem(DEMO_SESSION, '1')
      else sessionStorage.removeItem(DEMO_SESSION)
    }
  }

  // From inside the dashboard: Demo needs no sign-in; Live asks for one if there's no session yet.
  function switchModeFromShell(next: DataMode) {
    if (next === 'demo' && !DEMO_ENABLED) return
    if (next === 'demo') markSignedIn('demo', true)
    setMode(next)
  }

  function signOut() {
    getSource(mode).logout()
    markSignedIn(mode, false)
  }

  const showShell = signedIn[mode]
  const fade = {
    initial: { opacity: 0, scale: reduce ? 1 : 0.985, filter: reduce ? 'none' : 'blur(6px)' },
    animate: { opacity: 1, scale: 1, filter: 'blur(0px)', transition: { duration: 0.36, ease: [0.23, 1, 0.32, 1] as const } },
    exit: { opacity: 0, scale: reduce ? 1 : 0.985, filter: reduce ? 'none' : 'blur(6px)', transition: { duration: 0.2, ease: [0.23, 1, 0.32, 1] as const } },
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {showShell ? (
        <m.div key={`shell-${mode}`} className="screen" {...fade}>
          <Shell
            mode={mode}
            source={getSource(mode)}
            themePref={theme.pref}
            onThemeChange={theme.setPref}
            onModeChange={switchModeFromShell}
            onSignOut={signOut}
          />
        </m.div>
      ) : (
        <m.div key="login" className="screen" {...fade}>
          <Login
            mode={mode}
            notice={notice}
            onModeChange={setMode}
            onSignedIn={() => {
              setNotice(null)
              markSignedIn(mode, true)
            }}
          />
        </m.div>
      )}
    </AnimatePresence>
  )
}
