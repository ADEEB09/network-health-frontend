// Product-level settings. Rename the product here; nothing else in the UI hardcodes it.
//
// In production these can be changed without rebuilding: the Docker image rewrites
// /config.js from environment variables at container start (deploy/docker-entrypoint.d).
// public/config.js is the development default (empty, so the values below apply).

import type { DataMode } from './data/types'

interface RuntimeConfig {
  appName?: string
  /** Show the Demo data source. Off in production so people only ever see real data. */
  enableDemo?: boolean
  /**
   * The server signs in for everyone with a read-only token (deploy/office): no login screen,
   * no sign-out, no Demo.
   */
  serverAuth?: boolean
  /** Seconds between automatic refreshes (10–600). */
  refreshSeconds?: number
}

const runtime: RuntimeConfig = (globalThis as { __NH_CONFIG__?: RuntimeConfig }).__NH_CONFIG__ ?? {}

export const APP_NAME = runtime.appName?.trim() || 'Network Health'
export const APP_TAGLINE = 'Host status, open problems and network performance'

/** No login: the server holds a read-only token and adds it to every API call. */
export const SERVER_AUTH = runtime.serverAuth === true

/** Whether the Demo data source is offered at all. */
export const DEMO_ENABLED = !SERVER_AUTH && (runtime.enableDemo ?? true)

/** How often the dashboard pulls fresh data. */
export const REFRESH_MS = Math.min(600, Math.max(10, Number(runtime.refreshSeconds) || 30)) * 1000

/** Demo is the default where it is enabled, so a presentation never depends on a backend. */
export const DEFAULT_MODE: DataMode = DEMO_ENABLED ? 'demo' : 'live'

export const STORAGE_KEYS = {
  mode: 'nh.mode',
  theme: 'nh.theme',
} as const
