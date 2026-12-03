import { useEffect, useState } from 'react'
import { STORAGE_KEYS } from '../config'

export type ThemePref = 'system' | 'light' | 'dark'

const QUERY = '(prefers-color-scheme: dark)'

function readPref(): ThemePref {
  const v = localStorage.getItem(STORAGE_KEYS.theme)
  return v === 'light' || v === 'dark' ? v : 'system'
}

/** Follows the system theme by default; a manual choice overrides and persists. */
export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(readPref)
  const [systemDark, setSystemDark] = useState(() => matchMedia(QUERY).matches)

  useEffect(() => {
    const mq = matchMedia(QUERY)
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const resolved: 'light' | 'dark' = pref === 'system' ? (systemDark ? 'dark' : 'light') : pref

  useEffect(() => {
    const root = document.documentElement
    if (root.dataset.theme === resolved) return
    // Ease the light/dark swap instead of an abrupt brightness jump.
    root.classList.add('theme-transition')
    root.dataset.theme = resolved
    const t = setTimeout(() => root.classList.remove('theme-transition'), 320)
    return () => clearTimeout(t)
  }, [resolved])

  useEffect(() => {
    if (pref === 'system') localStorage.removeItem(STORAGE_KEYS.theme)
    else localStorage.setItem(STORAGE_KEYS.theme, pref)
  }, [pref])

  return { pref, resolved, setPref }
}
