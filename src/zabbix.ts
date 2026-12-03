// Minimal typed Zabbix 8.0 JSON-RPC client. The session token travels as a Bearer header.
// All calls go through the Vite dev proxy at /zbx (see vite.config.ts).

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
  clock: string
  value: string
}

let token: string | null = null

async function rpc<T>(method: string, params: unknown): Promise<T> {
  const res = await fetch('/zbx', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json-rpc',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
  })
  if (!res.ok) {
    throw new Error(`The monitoring server responded with HTTP ${res.status}.`)
  }
  const body = await res.json()
  if (body.error) {
    // `data` carries the human-readable reason ("Incorrect user name or password…");
    // `message` is a generic class like "Application error.".
    throw new Error(body.error.data || body.error.message)
  }
  return body.result as T
}

export async function login(username: string, password: string): Promise<void> {
  token = await rpc<string>('user.login', { username, password })
}

export function logout(): void {
  if (token) {
    // Best effort: end the server session too, but never block the UI on it.
    rpc('user.logout', []).catch(() => {})
  }
  token = null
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

/** Raw history for items of a single value type, oldest first. */
export function getHistory(
  itemids: string[],
  valueType: number,
  timeFrom: number,
  timeTill: number,
): Promise<ZbxHistoryPoint[]> {
  return rpc<ZbxHistoryPoint[]>('history.get', {
    output: ['clock', 'value'],
    history: valueType,
    itemids,
    time_from: Math.floor(timeFrom / 1000),
    time_till: Math.floor(timeTill / 1000),
    sortfield: 'clock',
    sortorder: 'ASC',
    limit: 10000,
  })
}
