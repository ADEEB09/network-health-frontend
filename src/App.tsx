import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'
import {
  AVAILABILITY,
  PRIORITY_COLORS,
  PRIORITY_NAMES,
  getHosts,
  getProblems,
  login,
  logout,
} from './zabbix'
import type { HostRow, Problem } from './zabbix'

function LoginForm({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [username, setUsername] = useState('Admin')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      await login(username, password)
      onLoggedIn()
    } catch (err) {
      setError(String(err))
    }
  }

  return (
    <form onSubmit={submit} className="login">
      <h2>Zabbix login</h2>
      <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" />
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
      />
      <button type="submit">Sign in</button>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [hosts, setHosts] = useState<HostRow[]>([])
  const [problems, setProblems] = useState<Problem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [updated, setUpdated] = useState<Date | null>(null)

  async function refresh() {
    try {
      const [h, p] = await Promise.all([getHosts(), getProblems()])
      setHosts(h)
      setProblems(p)
      setUpdated(new Date())
      setError(null)
    } catch (err) {
      setError(String(err))
    }
  }

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 30000)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const unavailable = hosts.filter((h) => h.available === '2').length

  return (
    <div>
      <header>
        <h1>Network health</h1>
        <div>
          <button onClick={refresh}>Refresh</button>
          <button
            onClick={() => {
              logout()
              onLogout()
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <section className="cards">
        <div className="card">
          <span>Hosts</span>
          <strong>{hosts.length}</strong>
        </div>
        <div className="card">
          <span>Unavailable</span>
          <strong className={unavailable > 0 ? 'down' : ''}>{unavailable}</strong>
        </div>
        <div className="card">
          <span>Active problems</span>
          <strong>{problems.length}</strong>
        </div>
      </section>

      <h2>Active problems</h2>
      {problems.length === 0 ? (
        <p className="muted">No active problems.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Severity</th>
              <th>Host</th>
              <th>Problem</th>
              <th>Since</th>
            </tr>
          </thead>
          <tbody>
            {problems.map((p) => (
              <tr key={p.triggerid}>
                <td>
                  <span className="sev" style={{ background: PRIORITY_COLORS[Number(p.priority)] }}>
                    {PRIORITY_NAMES[Number(p.priority)]}
                  </span>
                </td>
                <td>{p.hosts.map((h) => h.host).join(', ')}</td>
                <td>{p.description}</td>
                <td>{new Date(Number(p.lastchange) * 1000).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Hosts</h2>
      <table>
        <thead>
          <tr>
            <th>Host</th>
            <th>Status</th>
            <th>Availability</th>
          </tr>
        </thead>
        <tbody>
          {hosts.map((h) => (
            <tr key={h.hostid}>
              <td>{h.host}</td>
              <td>{h.status === '0' ? 'Enabled' : 'Disabled'}</td>
              <td className={h.available === '2' ? 'down' : ''}>{AVAILABILITY[Number(h.available)]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {updated && (
        <p className="muted">Updated {updated.toLocaleTimeString()} (refreshes every 30 seconds)</p>
      )}
    </div>
  )
}

export default function App() {
  const [loggedIn, setLoggedIn] = useState(false)
  return loggedIn ? (
    <Dashboard onLogout={() => setLoggedIn(false)} />
  ) : (
    <LoginForm onLoggedIn={() => setLoggedIn(true)} />
  )
}
