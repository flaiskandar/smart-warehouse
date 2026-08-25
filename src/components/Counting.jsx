import { useMemo, useState } from 'react'
import { useWarehouse } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, Field, EmptyState, PermissionNotice, inputClass, fmtDateTime } from './ui.jsx'

export default function Counting() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { counts, zones, products } = state

  const [countModal, setCountModal] = useState(false)
  const [zoneId, setZoneId] = useState('')
  const [counted, setCounted] = useState({})
  const [error, setError] = useState('')

  const zone = zones.find((z) => z.id === zoneId)

  const zoneItems = useMemo(() => {
    if (!zone) return []
    const items = []
    for (const p of products) {
      for (const alloc of p.bins) {
        const bin = zone.bins.find((b) => b.id === alloc.binId)
        if (bin) items.push({ productId: p.id, binId: alloc.binId, expected: alloc.qty })
      }
    }
    return items
  }, [zone, products])

  const openCount = () => {
    setZoneId(zones[0]?.id || '')
    setCounted({})
    setError('')
    setCountModal(true)
  }

  const setCountedValue = (productId, binId, val) => {
    const n = Number(val)
    setCounted((prev) => ({
      ...prev,
      [`${productId}:${binId}`]: Number.isFinite(n) && n >= 0 ? n : 0,
    }))
  }

  const submit = (apply) => {
    const items = zoneItems.map((it) => ({
      productId: it.productId,
      binId: it.binId,
      counted: counted[`${it.productId}:${it.binId}`] ?? it.expected,
    }))
    if (!items.length) return setError('This zone has no stock to count.')
    dispatch({ type: 'saveCount', zoneId, items, apply })
    setCountModal(false)
  }

  const totalDiff = (session) => session.items.reduce((s, i) => s + i.diff, 0)

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Cycle Counts</h1>
          <p className="sub">Reconcile physical stock against the system by bin.</p>
        </div>
        {can('movement.record') && (
          <div className="page-actions">
            <button className="btn btn-primary" onClick={openCount}>Start count</button>
          </div>
        )}
      </header>

      {!can('movement.record') && (
        <div className="card notice-card">
          <PermissionNotice>
            Counting sessions are read-only for you. An Operator or Manager can start and apply counts.
          </PermissionNotice>
        </div>
      )}

      {counts.length === 0 ? (
        <div className="card">
          <EmptyState icon="☑" title="No count sessions yet" message="Start a count to reconcile a zone's bins." />
        </div>
      ) : (
        <div className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Zone</th>
                <th className="num">Items</th>
                <th className="num">Net variance</th>
                <th>Status</th>
                <th>By</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((c) => {
                const z = zones.find((x) => x.id === c.zoneId)
                return (
                  <tr key={c.id}>
                    <td className="mono">{c.ref}</td>
                    <td>{z ? z.name : '—'}</td>
                    <td className="num">{c.items.length}</td>
                    <td className={`num ${totalDiff(c) === 0 ? '' : totalDiff(c) > 0 ? 't-green' : 't-red'}`}>
                      {totalDiff(c) > 0 ? '+' : ''}{totalDiff(c)}
                    </td>
                    <td>
                      <Badge variant={c.status === 'applied' ? 'ok' : 'slate'}>{c.status}</Badge>
                    </td>
                    <td className="muted">{c.by}</td>
                    <td className="muted">{fmtDateTime(c.ts)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {countModal && zone && (
        <Modal
          title={`Count ${zone.name}`}
          onClose={() => setCountModal(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setCountModal(false)}>Cancel</button>
              <button className="btn btn-primary-outline" onClick={() => submit(false)}>Save count</button>
              <button className="btn btn-primary" onClick={() => submit(true)}>Save &amp; apply adjustments</button>
            </>
          }
        >
          {error && <div className="form-error">{error}</div>}
          <Field label="Zone">
            <select className={inputClass} value={zoneId} onChange={(e) => { setZoneId(e.target.value); setCounted({}) }}>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name}</option>
              ))}
            </select>
          </Field>
          {zoneItems.length === 0 ? (
            <div className="list-empty">No stock is allocated in this zone.</div>
          ) : (
            <div className="count-items">
              {zoneItems.map((it, i) => {
                const p = products.find((x) => x.id === it.productId)
                const bin = zone.bins.find((b) => b.id === it.binId)
                const val = counted[`${it.productId}:${it.binId}`] ?? it.expected
                const diff = val - it.expected
                return (
                  <div className="count-item" key={i}>
                    <div className="count-item-meta">
                      <div className="cell-title">{p?.name || '—'}</div>
                      <div className="cell-sub mono">{bin ? bin.code : '—'} · expected {it.expected}</div>
                    </div>
                    <input
                      className="input count-input"
                      type="number"
                      min="0"
                      value={val}
                      onChange={(e) => setCountedValue(it.productId, it.binId, e.target.value)}
                    />
                    <span className={`count-diff ${diff === 0 ? 'muted' : diff > 0 ? 't-green' : 't-red'}`}>
                      {diff > 0 ? '+' : ''}{diff}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
