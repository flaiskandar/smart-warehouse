import { useState } from 'react'
import { useAuth } from '../data/auth.jsx'
import { useWarehouse } from '../data/store.jsx'

export default function Login() {
  const { login } = useAuth()
  const { load } = useWarehouse()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showHint, setShowHint] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const res = await login(username, password)
    if (!res.ok) {
      setError(res.message)
      setBusy(false)
      return
    }
    await load()
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">Swissen</div>
            <div className="brand-sub">Smart Warehouse</div>
          </div>
        </div>
        <h1 className="login-title">Sign in</h1>
        <p className="login-sub">Restricted access — who you are controls what you can do.</p>

        <form className="login-form" onSubmit={submit}>
          {error && <div className="form-error">{error}</div>}
          <label className="field">
            <span className="field-label">Username</span>
            <input
              className="input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              className="input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </label>
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <div className="login-hint">
          <button className="link-btn" onClick={() => setShowHint((s) => !s)}>
            {showHint ? 'Hide demo accounts' : 'Show demo accounts'}
          </button>
          {showHint && (
            <table className="login-accounts">
              <tbody>
                <tr><td className="mono">admin</td><td className="mono">admin123</td><td>Manager — full access</td></tr>
                <tr><td className="mono">operator</td><td className="mono">op123</td><td>Operator — records inbound/outbound</td></tr>
                <tr><td className="mono">auditor</td><td className="mono">audit123</td><td>Auditor — read-only</td></tr>
              </tbody>
            </table>
          )}
        </div>

        <p className="login-foot">
          Credentials are verified against the Swissen API with a signed session token — passwords
          are stored hashed.
        </p>
      </div>
    </div>
  )
}
