import { useState } from 'react'
import { useWarehouse, useBinUsage } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, Field, PermissionNotice, inputClass } from './ui.jsx'

export default function Zones() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { zones, products, sites, temps } = state
  const { usage } = useBinUsage(state)

  const [zoneModal, setZoneModal] = useState(false)
  const [zoneForm, setZoneForm] = useState({ name: '', type: 'storage', siteId: '' })
  const [binModal, setBinModal] = useState(null)
  const [binForm, setBinForm] = useState({ code: '', capacity: '' })
  const [tempInputs, setTempInputs] = useState({})
  const [error, setError] = useState('')

  const siteOf = (id) => sites.find((s) => s.id === id)
  const lastTempFor = (zoneId) => temps.find((t) => t.zoneId === zoneId)?.temp

  const zoneCap = (z) => z.bins.reduce((s, b) => s + b.capacity, 0)
  const zoneUsed = (z) => z.bins.reduce((s, b) => s + (usage.get(b.id) || 0), 0)

  const contentsOf = (binId) => {
    const out = []
    for (const p of products) {
      const alloc = p.bins.find((b) => b.binId === binId)
      if (alloc) out.push({ sku: p.sku, name: p.name, qty: alloc.qty })
    }
    return out
  }

  const addZone = (e) => {
    e.preventDefault()
    if (!zoneForm.name.trim()) return setError('Zone name is required.')
    dispatch({
      type: 'addZone',
      zone: { name: zoneForm.name.trim(), type: zoneForm.type, siteId: zoneForm.siteId || undefined },
    })
    setZoneModal(false)
    setError('')
  }

  const logTemp = (zoneId) => {
    const val = tempInputs[zoneId]
    const temp = Number(val)
    if (!Number.isFinite(temp)) return
    dispatch({ type: 'logTemp', zoneId, temp })
    setTempInputs((prev) => ({ ...prev, [zoneId]: '' }))
  }

  const addBin = (e) => {
    e.preventDefault()
    const capacity = Number(binForm.capacity)
    if (!binForm.code.trim()) return setError('Bin code is required.')
    if (!Number.isFinite(capacity) || capacity <= 0) return setError('Enter a valid capacity.')
    dispatch({
      type: 'addBin',
      zoneId: binModal,
      bin: { code: binForm.code.trim().toUpperCase(), capacity },
    })
    setBinModal(null)
    setBinForm({ code: '', capacity: '' })
    setError('')
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Zones & Bins</h1>
          <p className="sub">{zones.length} zones · {zones.reduce((s, z) => s + z.bins.length, 0)} bins</p>
        </div>
        <div className="page-actions">
          {can('zones.manage') && (
            <button className="btn btn-primary" onClick={() => { setZoneForm({ name: '', type: 'storage', siteId: sites[0]?.id || '' }); setError(''); setZoneModal(true) }}>
              Add zone
            </button>
          )}
        </div>
      </header>

      {!can('zones.manage') && (
        <div className="card notice-card">
          <PermissionNotice>
            The warehouse layout is read-only for you. Sign in as a Manager to add zones or bins.
          </PermissionNotice>
        </div>
      )}

      <div className="zone-grid">
        {zones.map((z) => {
          const cap = zoneCap(z)
          const used = zoneUsed(z)
          const pct = cap ? Math.round((used / cap) * 100) : 0
          const site = siteOf(z.siteId)
          const lastTemp = z.type === 'cold' ? lastTempFor(z.id) : null
          const coldOk = lastTemp !== undefined && lastTemp >= 0 && lastTemp <= 8
          return (
            <div className="card zone" key={z.id}>
              <div className="zone-head">
                <div>
                  <h3>{z.name}</h3>
                  <div className="zone-type">
                    <Badge variant={z.type}>{z.type}</Badge>
                    {site && <span className="chip">{site.code} · {site.name}</span>}
                  </div>
                </div>
                {can('zones.manage') && (
                  <button className="btn btn-ghost btn-sm" onClick={() => { setBinForm({ code: '', capacity: '' }); setError(''); setBinModal(z.id) }}>
                    + Bin
                  </button>
                )}
              </div>
              {z.type === 'cold' && (
                <div className="cold-widget">
                  <div className="cold-temp">
                    {lastTemp !== undefined ? (
                      <>
                        <span className={`cold-value ${coldOk ? 'cold-ok' : 'cold-bad'}`}>{lastTemp}°C</span>
                        <span className="cold-label">last reading</span>
                      </>
                    ) : (
                      <span className="cold-label">no temperature logged yet</span>
                    )}
                  </div>
                  {can('movement.record') && (
                    <div className="cold-log">
                      <input
                        className="input cold-input"
                        type="number"
                        step="0.1"
                        placeholder="Temp °C"
                        value={tempInputs[z.id] || ''}
                        onChange={(e) => setTempInputs((prev) => ({ ...prev, [z.id]: e.target.value }))}
                      />
                      <button className="btn btn-ghost btn-sm" onClick={() => logTemp(z.id)}>Log</button>
                    </div>
                  )}
                </div>
              )}
              <div className="zone-stats">
                <div>
                  <div className="zone-stat-num">{used.toLocaleString()}</div>
                  <div className="zone-stat-label">units stored</div>
                </div>
                <div>
                  <div className="zone-stat-num">{pct}%</div>
                  <div className="zone-stat-label">utilized</div>
                </div>
              </div>
              <div className="meter">
                <div className={`meter-fill ${pct >= 90 ? 'meter-danger' : pct >= 70 ? 'meter-warn' : ''}`} style={{ width: `${Math.min(pct, 100)}%` }} />
              </div>
              <div className="bin-list">
                {z.bins.map((b) => {
                  const u = usage.get(b.id) || 0
                  const bpct = b.capacity ? Math.round((u / b.capacity) * 100) : 0
                  const contents = contentsOf(b.id)
                  return (
                    <div className="bin" key={b.id}>
                      <div className="bin-top">
                        <span className="mono bin-code">{b.code}</span>
                        <span className="bin-cap">{u}/{b.capacity}</span>
                      </div>
                      <div className="meter meter-sm">
                        <div
                          className={`meter-fill ${bpct >= 90 ? 'meter-danger' : bpct >= 70 ? 'meter-warn' : ''}`}
                          style={{ width: `${Math.min(bpct, 100)}%` }}
                        />
                      </div>
                      <div className="bin-contents">
                        {contents.length === 0 ? (
                          <span className="bin-empty">empty</span>
                        ) : (
                          contents.map((c) => (
                            <span className="bin-item" key={c.sku}>
                              {c.sku} × {c.qty}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  )
                })}
                {z.bins.length === 0 && <div className="bin-empty">No bins yet — add one above.</div>}
              </div>
            </div>
          )
        })}
      </div>

      {zoneModal && (
        <Modal
          title="Add zone"
          onClose={() => setZoneModal(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setZoneModal(false)}>Cancel</button>
              <button className="btn btn-primary" form="zone-form" type="submit">Add zone</button>
            </>
          }
        >
          <form id="zone-form" className="form" onSubmit={addZone}>
            {error && <div className="form-error">{error}</div>}
            <Field label="Zone name">
              <input className={inputClass} value={zoneForm.name} onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })} placeholder="e.g. Ambient Dry" />
            </Field>
            <Field label="Zone type">
              <select className={inputClass} value={zoneForm.type} onChange={(e) => setZoneForm({ ...zoneForm, type: e.target.value })}>
                <option value="storage">Storage</option>
                <option value="cold">Cold</option>
                <option value="pick">Pick</option>
                <option value="bulk">Bulk / Receiving</option>
              </select>
            </Field>
            <Field label="Site / location">
              <select className={inputClass} value={zoneForm.siteId} onChange={(e) => setZoneForm({ ...zoneForm, siteId: e.target.value })}>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} · {s.name}</option>
                ))}
              </select>
            </Field>
          </form>
        </Modal>
      )}

      {binModal && (
        <Modal
          title="Add bin"
          onClose={() => setBinModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setBinModal(null)}>Cancel</button>
              <button className="btn btn-primary" form="bin-form" type="submit">Add bin</button>
            </>
          }
        >
          <form id="bin-form" className="form" onSubmit={addBin}>
            {error && <div className="form-error">{error}</div>}
            <div className="form-row">
              <Field label="Bin code">
                <input className={inputClass} value={binForm.code} onChange={(e) => setBinForm({ ...binForm, code: e.target.value })} placeholder="E-01" />
              </Field>
              <Field label="Capacity (units)">
                <input className={inputClass} type="number" min="1" value={binForm.capacity} onChange={(e) => setBinForm({ ...binForm, capacity: e.target.value })} />
              </Field>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
