import { useMemo, useState } from 'react'
import { useWarehouse, useBinUsage } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, Field, EmptyState, PermissionNotice, currency, inputClass, fmtDateTime } from './ui.jsx'

const statusBadge = { open: 'ok', received: 'blue', closed: 'slate' }

function useFefoLots(state, productId) {
  return useMemo(
    () =>
      state.lots
        .filter((l) => l.productId === productId && l.qty > 0)
        .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999')),
    [state.lots, productId],
  )
}

export default function Orders() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { products, orders } = state
  const { usage } = useBinUsage(state)
  const [filterType, setFilterType] = useState('all')
  const [newModal, setNewModal] = useState(null)
  const [newForm, setNewForm] = useState({ counterparty: '', lines: [{ productId: '', qty: '', price: '' }] })
  const [receive, setReceive] = useState(null)
  const [ship, setShip] = useState(null)
  const [form, setForm] = useState({})
  const [error, setError] = useState('')

  const bins = useMemo(() => state.zones.flatMap((z) => z.bins.map((b) => ({ ...b, zoneName: z.name }))), [state.zones])
  const productOf = (id) => products.find((p) => p.id === id)

  const shipLine = ship ? ship.lines[Number(form.lineIdx)] : null
  const shipLots = useFefoLots(state, shipLine?.productId)

  const filtered = useMemo(
    () => (filterType === 'all' ? orders : orders.filter((o) => o.type === filterType)),
    [orders, filterType],
  )

  const openNew = (type) => {
    setNewForm({ counterparty: '', lines: [{ productId: products[0]?.id || '', qty: '', price: '' }] })
    setNewModal(type)
    setError('')
  }

  const submitNew = (e) => {
    e.preventDefault()
    const lines = newForm.lines
      .map((l) => ({ productId: l.productId, qty: Number(l.qty), price: Number(l.price) || 0 }))
      .filter((l) => l.productId && Number.isFinite(l.qty) && l.qty > 0)
    if (!newForm.counterparty.trim()) return setError('Counterparty is required.')
    if (!lines.length) return setError('Add at least one valid line.')
    dispatch({ type: 'addOrder', orderType: newModal, counterparty: newForm.counterparty.trim(), lines })
    setNewModal(null)
  }

  const openReceive = (order) => {
    setReceive(order)
    const first = order.lines.find((l) => l.received < l.qty)
    setForm({
      lineIdx: order.lines.indexOf(first),
      qty: first ? String(first.qty - first.received) : '',
      binId: '',
      lotNo: '',
      expiry: '',
    })
    setError('')
  }

  const openShip = (order) => {
    setShip(order)
    const first = order.lines.find((l) => l.shipped < l.qty)
    setForm({
      lineIdx: order.lines.indexOf(first),
      qty: first ? String(first.qty - first.shipped) : '',
      binId: '',
      lotId: '',
    })
    setError('')
  }

  const submitReceive = (e) => {
    e.preventDefault()
    const qty = Number(form.qty)
    if (!Number.isFinite(qty) || qty <= 0) return setError('Enter a valid quantity.')
    if (!form.binId) return setError('Choose a destination bin.')
    dispatch({
      type: 'receiveOrderLine',
      orderId: receive.id,
      lineIdx: Number(form.lineIdx),
      qty,
      binId: form.binId,
      lotNo: form.lotNo.trim(),
      expiry: form.expiry || undefined,
    })
    setReceive(null)
  }

  const submitShip = (e) => {
    e.preventDefault()
    const line = ship.lines[Number(form.lineIdx)]
    const qty = Number(form.qty)
    if (!Number.isFinite(qty) || qty <= 0) return setError('Enter a valid quantity.')
    if (qty > (productOf(line.productId)?.stock || 0)) {
      return setError('Not enough stock on hand.')
    }
    dispatch({
      type: 'shipOrderLine',
      orderId: ship.id,
      lineIdx: Number(form.lineIdx),
      qty,
      binId: form.binId || undefined,
      lotId: form.lotId || undefined,
    })
    setShip(null)
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Orders</h1>
          <p className="sub">Purchase orders drive inbound receiving; sales orders drive outbound shipping.</p>
        </div>
        {can('movement.record') && (
          <div className="page-actions">
            <button className="btn btn-primary" onClick={() => openNew('po')}>+ Purchase order</button>
            <button className="btn btn-primary-outline" onClick={() => openNew('so')}>+ Sales order</button>
          </div>
        )}
      </header>

      {!can('movement.record') && (
        <div className="card notice-card">
          <PermissionNotice>
            Orders are read-only for you. An Operator or Manager can create, receive and ship orders.
          </PermissionNotice>
        </div>
      )}

      <div className="toolbar card">
        <div className="seg">
          {['all', 'po', 'so'].map((t) => (
            <button key={t} className={`seg-item ${filterType === t ? 'active' : ''}`} onClick={() => setFilterType(t)}>
              {t === 'all' ? 'All' : t === 'po' ? 'Purchase (PO)' : 'Sales (SO)'}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState icon="▤" title="No orders" message="Create a purchase or sales order to get started." />
        </div>
      ) : (
        <div className="order-list">
          {filtered.map((order) => (
            <div className="card order" key={order.id}>
              <div className="order-head">
                <div>
                  <div className="order-title">
                    <Badge variant={order.type === 'po' ? 'inbound' : 'outbound'}>{order.ref}</Badge>
                    <span>{order.counterparty}</span>
                  </div>
                  <div className="order-sub muted">{fmtDateTime(order.date)}</div>
                </div>
                <div className="order-actions">
                  <Badge variant={statusBadge[order.status]}>{order.status}</Badge>
                  {can('movement.record') && order.status === 'open' && order.type === 'po' && (
                    <button className="btn btn-primary-outline btn-sm" onClick={() => openReceive(order)}>Receive</button>
                  )}
                  {can('movement.record') && order.status === 'open' && order.type === 'so' && (
                    <button className="btn btn-primary-outline btn-sm" onClick={() => openShip(order)}>Ship</button>
                  )}
                  {can('movement.record') && order.status === 'open' && (
                    <button className="btn btn-ghost btn-sm" onClick={() => dispatch({ type: 'updateOrder', orderId: order.id, patch: { status: 'closed' } })}>Close</button>
                  )}
                  {can('movement.record') && order.status !== 'closed' && (
                    <button className="icon-btn danger" title="Delete order" onClick={() => dispatch({ type: 'deleteOrder', orderId: order.id })}>✕</button>
                  )}
                </div>
              </div>
              <table className="table table-sm">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="num">Qty</th>
                    {order.type === 'po' && <th className="num">Received</th>}
                    {order.type === 'so' && <th className="num">Shipped</th>}
                    <th className="num">Price</th>
                    <th>Line status</th>
                  </tr>
                </thead>
                <tbody>
                  {order.lines.map((line, i) => {
                    const p = productOf(line.productId)
                    const done = order.type === 'po' ? line.received : line.shipped
                    const complete = done >= line.qty
                    return (
                      <tr key={i}>
                        <td>
                          <div className="cell-title">{p ? p.name : '—'}</div>
                          <div className="cell-sub mono">{p ? p.sku : 'deleted'}</div>
                        </td>
                        <td className="num">{line.qty}</td>
                        {order.type === 'po' && <td className="num">{line.received}</td>}
                        {order.type === 'so' && <td className="num">{line.shipped}</td>}
                        <td className="num">{currency(line.price)}</td>
                        <td>{complete ? <Badge variant="ok">complete</Badge> : <Badge variant="low">{done}/{line.qty}</Badge>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {newModal && (
        <Modal
          title={`New ${newModal === 'po' ? 'purchase order' : 'sales order'}`}
          onClose={() => setNewModal(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setNewModal(null)}>Cancel</button>
              <button className="btn btn-primary" form="new-order-form" type="submit">Create order</button>
            </>
          }
        >
          <form id="new-order-form" className="form" onSubmit={submitNew}>
            {error && <div className="form-error">{error}</div>}
            <Field label={newModal === 'po' ? 'Supplier' : 'Customer'}>
              <input className={inputClass} value={newForm.counterparty} onChange={(e) => setNewForm({ ...newForm, counterparty: e.target.value })} placeholder="Company name" />
            </Field>
            <div className="form-label">Lines</div>
            {newForm.lines.map((line, i) => (
              <div className="order-line-form" key={i}>
                <select
                  className={inputClass}
                  value={line.productId}
                  onChange={(e) => {
                    const lines = [...newForm.lines]
                    lines[i] = { ...lines[i], productId: e.target.value }
                    setNewForm({ ...newForm, lines })
                  }}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.sku} · {p.name}</option>
                  ))}
                </select>
                <input
                  className={inputClass}
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={line.qty}
                  onChange={(e) => {
                    const lines = [...newForm.lines]
                    lines[i] = { ...lines[i], qty: e.target.value }
                    setNewForm({ ...newForm, lines })
                  }}
                />
                <input
                  className={inputClass}
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="Price (RM)"
                  value={line.price}
                  onChange={(e) => {
                    const lines = [...newForm.lines]
                    lines[i] = { ...lines[i], price: e.target.value }
                    setNewForm({ ...newForm, lines })
                  }}
                />
                <button type="button" className="icon-btn danger" onClick={() => setNewForm({ ...newForm, lines: newForm.lines.filter((_, x) => x !== i) })}>✕</button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewForm({ ...newForm, lines: [...newForm.lines, { productId: products[0]?.id || '', qty: '', price: '' }] })}>
              + Add line
            </button>
          </form>
        </Modal>
      )}

      {receive && (() => {
        const bin = bins.find((b) => b.id === form.binId)
        const free = bin ? bin.capacity - (usage.get(bin.id) || 0) : 0
        return (
          <Modal
            title={`Receive against ${receive.ref}`}
            onClose={() => setReceive(null)}
            footer={
              <>
                <button className="btn btn-ghost" onClick={() => setReceive(null)}>Cancel</button>
                <button className="btn btn-primary" form="receive-form" type="submit">Receive</button>
              </>
            }
          >
            <form id="receive-form" className="form" onSubmit={submitReceive}>
              {error && <div className="form-error">{error}</div>}
              <Field label="Line">
                <select className={inputClass} value={form.lineIdx} onChange={(e) => setForm({ ...form, lineIdx: e.target.value, binId: '', lotNo: '', expiry: '' })}>
                  {receive.lines.map((l, i) => {
                    const pr = productOf(l.productId)
                    return (
                      <option key={i} value={i} disabled={l.received >= l.qty}>
                        {pr ? pr.name : '—'} — {l.received}/{l.qty} received
                      </option>
                    )
                  })}
                </select>
              </Field>
              {line && (
                <>
                  <Field label="Quantity to receive">
                    <input className={inputClass} type="number" min="1" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
                  </Field>
                  <Field label="Destination bin">
                    <select className={inputClass} value={form.binId} onChange={(e) => setForm({ ...form, binId: e.target.value })}>
                      <option value="">— choose —</option>
                      {bins.map((b) => (
                        <option key={b.id} value={b.id}>{b.code} · {b.zoneName} ({b.capacity - (usage.get(b.id) || 0)} free)</option>
                      ))}
                    </select>
                  </Field>
                  {bin && form.qty && Number(form.qty) > free && (
                    <div className="form-error">Bin {bin.code} only has {free} free slots.</div>
                  )}
                  <div className="form-row">
                    <Field label="Lot no. (optional)">
                      <input className={inputClass} value={form.lotNo} onChange={(e) => setForm({ ...form, lotNo: e.target.value })} placeholder="L-xxx" />
                    </Field>
                    <Field label="Expiry (optional)">
                      <input className={inputClass} type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} />
                    </Field>
                  </div>
                </>
              )}
            </form>
          </Modal>
        )
      })()}

      {ship && (() => {
        const line = shipLine
        const p = line ? productOf(line.productId) : null
        const lots = shipLots
        return (
          <Modal
            title={`Ship against ${ship.ref}`}
            onClose={() => setShip(null)}
            footer={
              <>
                <button className="btn btn-ghost" onClick={() => setShip(null)}>Cancel</button>
                <button className="btn btn-primary" form="ship-form" type="submit">Ship</button>
              </>
            }
          >
            <form id="ship-form" className="form" onSubmit={submitShip}>
              {error && <div className="form-error">{error}</div>}
              <Field label="Line">
                <select className={inputClass} value={form.lineIdx} onChange={(e) => setForm({ ...form, lineIdx: e.target.value, binId: '', lotId: '' })}>
                  {ship.lines.map((l, i) => {
                    const pr = productOf(l.productId)
                    return (
                      <option key={i} value={i} disabled={l.shipped >= l.qty}>
                        {pr ? pr.name : '—'} — {l.shipped}/{l.qty} shipped
                      </option>
                    )
                  })}
                </select>
              </Field>
              {line && (
                <>
                  <Field label="Quantity to ship">
                    <input className={inputClass} type="number" min="1" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })} />
                  </Field>
                  <Field label="Lot (FEFO — oldest expiry first)">
                    <select className={inputClass} value={form.lotId} onChange={(e) => setForm({ ...form, lotId: e.target.value })}>
                      <option value="">Auto / untracked stock</option>
                      {lots.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.lotNo} · expiry {l.expiry ? l.expiry.slice(0, 10) : '—'} · {l.qty} left
                        </option>
                      ))}
                    </select>
                  </Field>
                  {p && p.stock < Number(form.qty || 0) && (
                    <div className="form-error">Only {p.stock} units on hand.</div>
                  )}
                </>
              )}
            </form>
          </Modal>
        )
      })()}
    </div>
  )
}
