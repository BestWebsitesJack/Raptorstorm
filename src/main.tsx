import { Component, StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './lib/auth'
import { ToastProvider } from './lib/toast'
import './styles.css'

class Crash extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="auth"><div className="card">
        <h2 style={{ marginBottom: 10 }}>Something went wrong</h2>
        <p className="muted sm" style={{ marginBottom: 12 }}>{this.state.err.message}</p>
        <button className="btn" onClick={() => location.reload()}>Reload</button>
      </div></div>
    )
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Crash>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
    </Crash>
  </StrictMode>,
)
