import { useState } from 'react'
import type { FormEvent } from 'react'
import { FlaskConical, Radio } from 'lucide-react'
import { APP_NAME, APP_TAGLINE, DEMO_ENABLED } from '../config'
import { getSource } from '../data/source'
import type { DataMode } from '../data/types'
import { BrandMark } from './BrandMark'
import { Segmented } from './Segmented'

interface Props {
  mode: DataMode
  /** Shown where errors go, e.g. after a session expired. */
  notice?: string | null
  onModeChange: (mode: DataMode) => void
  onSignedIn: () => void
}

export function Login({ mode, notice, onModeChange, onSignedIn }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const demo = mode === 'demo'

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (demo) {
      onSignedIn()
      return
    }
    setBusy(true)
    setError(null)
    try {
      await getSource('live').login(username, password)
      onSignedIn()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(
        /fetch|network|HTTP|respond/i.test(msg)
          ? `Can't reach the monitoring server. Check it is running${DEMO_ENABLED ? ', or switch to Demo' : ''}.`
          : msg,
      )
      setBusy(false)
    }
  }

  return (
    <main className="login-screen">
      <form className="login-card glass-strong" onSubmit={submit} noValidate>
        <div className="login-brand">
          <BrandMark size={52} />
          <h1>{APP_NAME}</h1>
          <p>{APP_TAGLINE}</p>
        </div>

        {DEMO_ENABLED && (
          <Segmented
            label="Data source"
            value={mode}
            onChange={(m) => {
              setError(null)
              onModeChange(m)
            }}
            options={[
              { value: 'demo', label: 'Demo', icon: <FlaskConical size={15} aria-hidden="true" /> },
              { value: 'live', label: 'Live', icon: <Radio size={15} aria-hidden="true" /> },
            ]}
          />
        )}
        {/* Fixed-height hint: switching modes never moves the form. */}
        <p className="login-hint">
          {demo
            ? 'Explore with realistic sample data. No account or server needed.'
            : 'Sign in with your monitoring server account.'}
        </p>

        <fieldset className="login-fields" disabled={demo || busy}>
          <label className="field">
            <span>Username</span>
            <input
              value={demo ? 'demo' : username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required={!demo}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={demo ? 'demo-demo' : password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required={!demo}
            />
          </label>
        </fieldset>

        <button type="submit" className="btn btn-primary btn-block" disabled={busy || (!demo && !username)}>
          {demo ? 'Enter demo' : busy ? 'Signing in…' : 'Sign in'}
        </button>

        <p className="login-error" role="alert">
          {error ?? notice}
        </p>
      </form>
    </main>
  )
}
