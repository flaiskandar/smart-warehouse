import { useEffect, useState } from 'react'
import { api } from '../data/api.js'
import { EmptyState, fmtDateTime } from './ui.jsx'

export default function Activity() {
  const [audits, setAudits] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await api('/audit?limit=300')
      setAudits(data.audits)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Audit Log</h1>
          <p className="sub">Every action is recorded server-side with the user and a detail summary.</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary-outline" onClick={load} disabled={loading}>
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </header>

      {error && <div className="card form-error">{error}</div>}

      {!loading && audits.length === 0 ? (
        <div className="card">
          <EmptyState icon="▤" title="No audit entries yet" message="Record a movement or change something to see it here." />
        </div>
      ) : (
        <div className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>User</th>
                <th>Action</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a.id}>
                  <td className="muted">{fmtDateTime(a.ts)}</td>
                  <td>
                    <div className="cell-title">{a.username}</div>
                    <div className="cell-sub mono">{a.userId}</div>
                  </td>
                  <td><span className="chip mono">{a.action}</span></td>
                  <td className="muted mono">{JSON.stringify(a.detail)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
