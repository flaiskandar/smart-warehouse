import { useMemo, useState } from 'react'
import { useWarehouse, useBinUsage } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, Field, EmptyState, PermissionNotice, fmtDateTime, inputClass } from './ui.jsx'

const binsByZone = (zones) =>
  zones.flatMap((z) => z.bins.map((b) => ({ ...b, zoneName: z.name })))

export default function Movements() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { products, zones, movements } = state
  const { usage } = useBinUsage(state)

  const [modalOpen, setModalOpen] = useState(false)
  const [type, setType] = useState('inbound')
  const [productId, setProductId] = useState('')
  const [qty, setQty] = useState('')
  const [binId, setBinId] = useState('')
  const [lotNo, setLotNo] = useState('')
  const [expiry, setExpiry] = useState('')
  const [lotId, setLotId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [filterType, setFilterType] = useState('all')
  const [confirmDelete, setConfirmDelete] = useState(null)

  const bins = useMemo(() => binsByZone(zones), [zones])

  const lotsFor = (productId) =>
    state.lots
      .filter((l) => l.productId === productId && l.qty > 0)
      .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'))

  const open = (initialType) => {
    setType(initialType)
    setProductId(products[0]?.id || '')
    setBinId('')
    setQty('')
    setLotNo('')
    setExpiry('')
    setLotId('')
    setNote('')
    setError('')
    setModalOpen(true)
  }

  const selectedProduct = products.find((p) => p.id === productId)
  const selectedBin = bins.find((b) => b.id === binId)

  const effectiveBinId = binId || (selectedProduct?.bins[0]?.binId ?? '')
  const binCapacityLeft =
    (selectedBin ? selectedBin.capacity - (usage.get(selectedBin.id) || 0) : 0)

  const submit = (e) => {
    e.preventDefault()
    const q = Number(qty)
    if (!productId) return setError('Select a product.')
    if (!Number.isFinite(q) || q <= 0) return setError('Enter a valid quantity.')
    if (type === 'outbound' && q > selectedProduct.stock) {
      return setError(`Only ${selectedProduct.stock} units of ${selectedProduct.sku} on hand.`)
    }
    const bin = effectiveBinId ? bins.find((b) => b.id === effectiveBinId) : null
    if (!bin) return setError('Select a destination bin.')
    if (type === 'inbound' && q > bin.capacity - (usage.get(bin.id) || 0)) {
      return setError(`Bin ${bin.code} only has ${bin.capacity - (usage.get(bin.id) || 0)} free slots.`)
    }
    dispatch({
      type: 'recordMovement',
      kind: type,
      productId,
      qty: q,
      binId: bin.id,
      note: note.trim(),
      lotNo: type === 'inbound' ? lotNo.trim() : undefined,
      expiry: type === 'inbound' && expiry ? expiry : undefined,
      lotId: type === 'outbound' ? lotId || undefined : undefined,
    })
    setModalOpen(false)
  }

  const filtered = useMemo(() => {
    const list =
      filterType === 'all' ? movements : movements.filter((m) => m.type === filterType)
    return [...list].sort((a, b) => new Date(b.date) - new Date(a.date))
  }, [movements, filterType])

  const productOf = (id) => products.find((p) => p.id === id)
  const binOf = (id) => bins.find((b) => b.id === id)

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Inbound / Outbound</h1>
          <p className="sub">{movements.length} recorded movements in the ledger</p>
        </div>
        <div className="page-actions">
          {can('movement.record') && (
            <>
              <button className="btn btn-primary" onClick={() => open('inbound')}>+ Inbound</button>
              <button className="btn btn-primary-outline" onClick={() => open('outbound')}>− Outbound</button>
            </>
          )}
        </div>
      </header>

      <div className="toolbar card">
        <div className="seg">
          {['all', 'inbound', 'outbound', 'adjustment'].map((t) => (
            <button
              key={t}
              className={`seg-item ${filterType === t ? 'active' : ''}`}
              onClick={() => setFilterType(t)}
            >
              {t === 'all' ? 'All' : t === 'inbound' ? 'Inbound' : t === 'outbound' ? 'Outbound' : 'Adjustments'}
            </button>
          ))}
        </div>
        <div className="toolbar-spacer" />
        {can('movement.reverse') && (
          <span className="toolbar-note">Click a row's ✕ to reverse (undo) a movement.</span>
        )}
      </div>

      {!can('movement.record') && (
        <div className="card notice-card">
          <PermissionNotice>
            You have read-only access. Sign in as an Operator or Manager to record new inbound /
            outbound movements.
          </PermissionNotice>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState icon="⇄" title="No movements" message="Record your first inbound or outbound movement." />
        </div>
      ) : (
        <div className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Type</th>
                <th>Product</th>
                <th className="num">Qty</th>
                <th>Bin</th>
                <th>Date</th>
                <th>Note</th>
                <th>By</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((mv) => {
                const p = productOf(mv.productId)
                const b = binOf(mv.binId)
                return (
                  <tr key={mv.id}>
                    <td className="mono">{mv.ref}</td>
                    <td>
                      <Badge variant={mv.type}>{mv.type}</Badge>
                    </td>
                    <td>
                      <div className="cell-title">{p ? p.name : '—'}</div>
                      <div className="cell-sub mono">{p ? p.sku : 'deleted'}</div>
                    </td>
                    <td className={`num ${mv.type === 'inbound' ? 't-green' : 't-blue'}`}>
                      {mv.type === 'inbound' ? '+' : '−'}{mv.qty}
                    </td>
                    <td className="mono">{b ? b.code : '—'}</td>
                    <td className="muted">{fmtDateTime(mv.date)}</td>
                    <td className="muted">{mv.note}</td>
                    <td className="muted">{mv.by || '—'}</td>
                    <td className="actions">
                      {can('movement.reverse') && (
                        <button className="icon-btn danger" title="Undo" onClick={() => setConfirmDelete(mv)}>✕</button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <Modal
          title={`Record ${type}`}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="move-form" type="submit">Record movement</button>
            </>
          }
        >
          <form id="move-form" className="form" onSubmit={submit}>
            {error && <div className="form-error">{error}</div>}
            <div className="seg seg-block">
              {['inbound', 'outbound'].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`seg-item ${type === t ? 'active' : ''}`}
                  onClick={() => setType(t)}
                >
                  {t === 'inbound' ? '+ Inbound (receive)' : '− Outbound (ship)'}
                </button>
              ))}
            </div>
            <Field label="Product">
              <select className={inputClass} value={productId} onChange={(e) => { setProductId(e.target.value); setBinId('') }}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} · {p.name} ({p.stock} on hand)
                  </option>
                ))}
              </select>
            </Field>
            <div className="form-row">
              <Field label="Quantity">
                <input className={inputClass} type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
              </Field>
              <Field label={type === 'inbound' ? 'Destination bin' : 'Source bin'}>
                <select
                  className={inputClass}
                  value={effectiveBinId}
                  onChange={(e) => setBinId(e.target.value)}
                >
                  <option value="">— auto pick —</option>
                  {type === 'inbound'
                    ? bins.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} · {b.zoneName} ({b.capacity - (usage.get(b.id) || 0)} free)
                        </option>
                      ))
                    : selectedProduct?.bins.map((alloc) => {
                        const b = bins.find((x) => x.id === alloc.binId)
                        return (
                          <option key={alloc.binId} value={alloc.binId}>
                            {b ? b.code : alloc.binId} · {alloc.qty} on hand
                          </option>
                        )
                      })}
                </select>
              </Field>
            </div>
            {type === 'inbound' && selectedBin && (
              <div className={`capacity-hint ${qty && Number(qty) > binCapacityLeft ? 'bad' : ''}`}>
                {selectedBin.code} free space: {binCapacityLeft} units
                {qty && Number(qty) > binCapacityLeft ? ' — not enough for this quantity' : ''}
              </div>
            )}
            {type === 'inbound' && (
              <div className="form-row">
                <Field label="Lot no. (optional)">
                  <input className={inputClass} value={lotNo} onChange={(e) => setLotNo(e.target.value)} placeholder="L-xxx" />
                </Field>
                <Field label="Expiry (optional)">
                  <input className={inputClass} type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
                </Field>
              </div>
            )}
            {type === 'outbound' && (
              <Field label="Lot (FEFO — oldest expiry first)">
                <select className={inputClass} value={lotId} onChange={(e) => setLotId(e.target.value)}>
                  <option value="">Auto / untracked stock</option>
                  {lotsFor(productId).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.lotNo} · expiry {l.expiry ? l.expiry.slice(0, 10) : '—'} · {l.qty} left
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Note (optional)">
              <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'inbound' ? 'Supplier delivery…' : 'Customer order…'} />
            </Field>
          </form>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Reverse movement"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  dispatch({ type: 'deleteMovement', id: confirmDelete.id })
                  setConfirmDelete(null)
                }}
              >
                Reverse
              </button>
            </>
          }
        >
          <p>
            Reverse <strong>{confirmDelete.ref}</strong>? Stock will be adjusted back by{' '}
            <strong>{confirmDelete.qty} units</strong>.
          </p>
        </Modal>
      )}
    </div>
  )
}
