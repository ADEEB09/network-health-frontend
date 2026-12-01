// Minimal Zabbix JSON-RPC client. Zabbix 8.0 takes the session token as a Bearer header.

export type Problem = {
  triggerid: string
  description: string
  priority: string
  lastchange: string
  hosts: { host: string }[]
}

export type HostRow = {
  hostid: string
  host: string
  status: string
  available: string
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
  const body = await res.json()
  if (body.error) {
    throw new Error(`${body.error.message}: ${body.error.data ?? ''}`)
  }
  return body.result as T
}

export async function login(username: string, password: string): Promise<void> {
  token = await rpc<string>('user.login', { username, password })
}

export function logout(): void {
  token = null
}

export function getHosts(): Promise<HostRow[]> {
  return rpc<HostRow[]>('host.get', {
    output: ['hostid', 'host', 'status', 'available'],
    sortfield: 'host',
  })
}

// Triggers currently in PROBLEM state (value 1).
export function getProblems(): Promise<Problem[]> {
  return rpc<Problem[]>('trigger.get', {
    output: ['triggerid', 'description', 'priority', 'lastchange'],
    selectHosts: ['host'],
    filter: { value: 1 },
    monitored: true,
    skipDependent: true,
    sortfield: 'priority',
    sortorder: 'DESC',
  })
}

// Zabbix severity: 0 Not classified ... 5 Disaster
export const PRIORITY_NAMES = ['Not classified', 'Information', 'Warning', 'Average', 'High', 'Disaster']
export const PRIORITY_COLORS = ['#97AAB3', '#7499FF', '#FFC859', '#FFA059', '#E97659', '#E45959']

// host.available: 0 unknown, 1 available, 2 unavailable
export const AVAILABILITY = ['Unknown', 'Available', 'Unavailable']
