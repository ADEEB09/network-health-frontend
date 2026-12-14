// Minimal typed Zabbix 8.0 JSON-RPC client. The session token travels as a Bearer header.
// All calls go to /zbx on the app's own origin: the Vite dev proxy in development
// (vite.config.ts) and nginx in production (deploy/nginx). The browser never talks to
// the monitoring server directly, so there is no CORS setup and its address stays private.

export interface ZbxInterface {
  ip: string
  dns: string
  /** 0 unknown, 1 available, 2 unavailable (availability lives on interfaces in Zabbix 7+). */
  available: string
  type: string
  main: string
}

export interface ZbxHost {
  hostid: string
  host: string
  name: string
  /** 0 monitored, 1 not monitored */
  status: string
  interfaces: ZbxInterface[]
  hostgroups: { name: string }[]
}

export interface ZbxTrigger {
  triggerid: string
  description: string
  priority: string
  lastchange: string
  hosts: { hostid: string; host: string; name: string }[]
  lastEvent?: { acknowledged: string } | []
}

export interface ZbxItem {
  itemid: string
  hostid: string
  key_: string
  /** 0 float, 1 char, 2 log, 3 unsigned, 4 text */
  value_type: string
  units: string
  lastvalue: string
}

export interface ZbxHistoryPoint {
  itemid: string
  clock: string
  value: string
}

export interface ZbxTrendPoint {
  itemid: string
  clock: string
  value_avg: string
}

// The session token lives in sessionStorage: it survives a page reload but is gone when the
// tab closes, and it is never shared between tabs. (The CSP set by nginx blocks injected
// scripts, which is what would otherwise make storage readable to an attacker.)
const TOKEN_KEY = 'nh.session'
const REQUEST_TIMEOUT_MS = 20_000

let token: string | null = readToken()

function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function setToken(next: string | null) {
  token = next
  try {
    if (next) sessionStorage.setItem(TOKEN_KEY, next)
    else sessionStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage unavailable (private mode quirks): the session simply won't survive a reload.
  }
}

// Notified when the server rejects our token (expired, logged out elsewhere, user disabled).
const expiryListeners = new Set<() => void>()

/** Subscribe to session expiry. Returns an unsubscribe function. */
export function onSessionExpired(listener: () => void): () => void {
  expiryListeners.add(listener)
  return () => expiryListeners.delete(listener)
}

const EXPIRED = /session terminated|re-login|not authori[sz]ed|session.*expired/i

async function rpc<T>(method: string, params: unknown): Promise<T> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch('/zbx', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json-rpc',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
      signal: ctrl.signal,
    })
  } catch (err) {
    if (ctrl.signal.aborted) throw new Error('The monitoring server did not respond in time.')
    throw err
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) {
    throw new Error(`The monitoring server responded with HTTP ${res.status}.`)
  }
  const body = await res.json()
  if (body.error) {
    // `data` carries the human-readable reason ("Incorrect user name or password…");
    // `message` is a generic class like "Application error.".
    const reason: string = body.error.data || body.error.message
    if (token && method !== 'user.login' && method !== 'user.logout' && EXPIRED.test(reason)) {
      setToken(null)
      expiryListeners.forEach((l) => l())
    }
    throw new Error(reason)
  }
  return body.result as T
}

export async function login(username: string, password: string): Promise<void> {
  setToken(await rpc<string>('user.login', { username, password }))
}

export function logout(): void {
  if (token) {
    // Best effort: end the server session too, but never block the UI on it.
    rpc('user.logout', []).catch(() => {})
  }
  setToken(null)
}

export function isLoggedIn(): boolean {
  return token !== null
}

export function getHosts(): Promise<ZbxHost[]> {
  return rpc<ZbxHost[]>('host.get', {
    output: ['hostid', 'host', 'name', 'status'],
    selectInterfaces: ['ip', 'dns', 'available', 'type', 'main'],
    selectHostGroups: ['name'],
    sortfield: 'name',
  })
}

/** Triggers currently in PROBLEM state (value 1), most severe first. */
export function getProblems(): Promise<ZbxTrigger[]> {
  return rpc<ZbxTrigger[]>('trigger.get', {
    output: ['triggerid', 'description', 'priority', 'lastchange'],
    selectHosts: ['hostid', 'host', 'name'],
    selectLastEvent: ['acknowledged'],
    filter: { value: 1 },
    monitored: true,
    skipDependent: true,
    expandDescription: true,
    sortfield: 'priority',
    sortorder: 'DESC',
  })
}

/** Items whose key starts with any of the given prefixes, optionally limited to hosts. */
export function getItemsByKeyPrefix(prefixes: string[], hostids?: string[]): Promise<ZbxItem[]> {
  return rpc<ZbxItem[]>('item.get', {
    output: ['itemid', 'hostid', 'key_', 'value_type', 'units', 'lastvalue'],
    ...(hostids ? { hostids } : {}),
    search: { key_: prefixes },
    searchByAny: true,
    startSearch: true,
    monitored: true,
  })
}

export interface ZbxServiceItem {
  itemid: string
  hostid: string
  name: string
  key_: string
  lastvalue: string
  /** Epoch seconds of the latest value; "0" before the first check. */
  lastclock: string
  /** 0 normal, 1 not supported */
  state: string
}

/** Service checks linked by software discovery: net.tcp.service[...] and .perf[...]. */
export function getServiceItems(): Promise<ZbxServiceItem[]> {
  return rpc<ZbxServiceItem[]>('item.get', {
    output: ['itemid', 'hostid', 'name', 'key_', 'lastvalue', 'lastclock', 'state'],
    search: { key_: 'net.tcp.service' },
    startSearch: true,
    monitored: true,
  })
}

/** Raw history for items of a single value type, oldest first. */
export function getHistory(
  itemids: string[],
  valueType: number,
  timeFrom: number,
  timeTill: number,
): Promise<ZbxHistoryPoint[]> {
  return rpc<ZbxHistoryPoint[]>('history.get', {
    output: ['itemid', 'clock', 'value'],
    history: valueType,
    itemids,
    time_from: Math.floor(timeFrom / 1000),
    time_till: Math.floor(timeTill / 1000),
    sortfield: 'clock',
    sortorder: 'ASC',
  })
}

/** Hourly averages (much lighter than raw history for long, many-item ranges). */
export function getTrends(itemids: string[], timeFrom: number, timeTill: number): Promise<ZbxTrendPoint[]> {
  return rpc<ZbxTrendPoint[]>('trend.get', {
    output: ['itemid', 'clock', 'value_avg'],
    itemids,
    time_from: Math.floor(timeFrom / 1000),
    time_till: Math.floor(timeTill / 1000),
  })
}
