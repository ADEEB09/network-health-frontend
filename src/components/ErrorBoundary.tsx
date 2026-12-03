import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { APP_NAME } from '../config'
import { BrandMark } from './BrandMark'

interface State {
  failed: boolean
}

/** Last line of defence: an unexpected render error shows a calm recovery screen, not a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unexpected error', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="login-screen">
        <div className="login-card glass-strong" role="alert">
          <div className="login-brand">
            <BrandMark size={52} />
            <h1>{APP_NAME}</h1>
            <p>Something went wrong while showing this page.</p>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={() => location.reload()}>
            Reload
          </button>
        </div>
      </main>
    )
  }
}
