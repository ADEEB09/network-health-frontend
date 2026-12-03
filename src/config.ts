// Product-level settings. Rename the product here; nothing else in the UI hardcodes it.
export const APP_NAME = 'Network Health'
export const APP_TAGLINE = 'Your infrastructure, at a glance.'

/** How often the dashboard pulls fresh data. */
export const REFRESH_MS = 30_000

/** Demo mode is the default so a presentation never depends on a backend. */
export const DEFAULT_MODE = 'demo' as const

export const STORAGE_KEYS = {
  mode: 'nh.mode',
  theme: 'nh.theme',
} as const
