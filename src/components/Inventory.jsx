import { useMemo, useState } from 'react'
import { useWarehouse } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, Field, EmptyState, PermissionNotice, currency, inputClass } from './ui.jsx'

const categories = ['Dairy', 'Breakfast', 'Beverages', 'Snacks', 'Pantry', 'Frozen', 'Other']

const emptyForm = {
  sku: '',
  barcode: '',
  name: '',
  category: 'Other',
  price: '',
  reorderLevel: '',
  initialQty: '',
  binId: '',
  lotNo: '',
  expiry: '',
}

export default function Inventory() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { products } = state
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState('all')
  const [showLow, setShowLow] = useState(false)
  const [editing, setEditing] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)

  const bins = useMemo(
    () => state.zones.flatMap((z) => z.bins.map((b) => ({ ...b, zoneName: z.name }))),
    [state.zones],
  )

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const q = query.trim().toLowerCase()
      const matchQ =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      const matchC = cat === 'all' || p.category === cat
      const matchL = !showLow || p.stock <= p.reorderLevel
      return matchQ && matchC && matchL
    })
  }, [products, query, cat, showLow])

  const openAdd = () => {
    setEditing(null)
    setForm(emptyForm)
    setError('')
    setModalOpen(true)
  }

  const openEdit = (p) => {
    setEditing(p)
    setForm({
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      category: p.category,
      price: String(p.price),
      reorderLevel: String(p.reorderLevel),
      initialQty: '',
      binId: '',
      lotNo: '',
      expiry: '',
    })
    setError('')
    setModalOpen(true)
  }

  const closeModal = () => {
    setModalOpen(false)
    setEditing(null)
  }

  const submit = (e) => {
    e.preventDefault()
    const price = Number(form.price)
    const reorderLevel = Number(form.reorderLevel)
    if (!form.sku.trim() || !form.name.trim()) {
      setError('SKU and name are required.')
      return
    }
    if (!Number.isFinite(price) || price < 0) {
      setError('Enter a valid price.')
      return
    }
    if (!Number.isFinite(reorderLevel) || reorderLevel < 0) {
      setError('Enter a valid reorder level.')
      return
    }
    const initialQty = Number(form.initialQty)
    if (form.initialQty !== '' && (!Number.isFinite(initialQty) || initialQty < 0)) {
      setError('Enter a valid opening quantity.')
      return
    }
    if (!editing && initialQty > 0 && !form.binId) {
      setError('Choose a bin to store the opening stock.')
      return
    }
    if (editing) {
      dispatch({
        type: 'updateProduct',
        product: {
          id: editing.id,
          sku: form.sku.trim(),
          barcode: form.barcode.trim(),
          name: form.name.trim(),
          category: form.category,
          price,
          reorderLevel,
          stock: editing.stock,
          bins: editing.bins,
        },
      })
    } else {
      dispatch({
        type: 'addProduct',
        product: {
          sku: form.sku.trim(),
          barcode: form.barcode.trim(),
          name: form.name.trim(),
          category: form.category,
          price,
          reorderLevel,
          initialQty,
          binId: form.binId,
          lotNo: form.lotNo.trim(),
          expiry: form.expiry || undefined,
        },
      })
    }
    setEditing(null)
    setModalOpen(false)
  }

  const remove = (id) => {
    dispatch({ type: 'deleteProduct', id })
    setConfirmDelete(null)
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Inventory</h1>
          <p className="sub">{products.length} products tracked across all zones</p>
        </div>
        <div className="page-actions">
          {can('inventory.manage') && (
            <button className="btn btn-primary" onClick={openAdd}>Add product</button>
          )}
        </div>
      </header>

      {!can('inventory.manage') && (
        <div className="card notice-card">
          <PermissionNotice>
            You have read-only access to the catalogue. Sign in as a Manager to add, edit or delete
            products.
          </PermissionNotice>
        </div>
      )}

      <div className="toolbar card">
        <input
          className={inputClass}
          placeholder="Search by name or SKU…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className={inputClass} value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <label className="toggle">
          <input type="checkbox" checked={showLow} onChange={(e) => setShowLow(e.target.checked)} />
          Low stock only
        </label>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="▣"
            title="No products found"
            message="Adjust your filters or add a new product to get started."
          />
        </div>
      ) : (
        <div className="card table-card">
          <table className="table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Product</th>
                <th>Category</th>
                <th className="num">Price</th>
                <th className="num">Stock</th>
                <th>Status</th>
                <th className="num">Value</th>
                <th className="num">Bins</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const low = p.stock <= p.reorderLevel
                return (
                  <tr key={p.id}>
                    <td className="mono">{p.sku}</td>
                    <td>
                      <div className="cell-title">{p.name}</div>
                      {p.barcode && <div className="cell-sub mono">{p.barcode}</div>}
                    </td>
                    <td><span className="chip">{p.category}</span></td>
                    <td className="num">{currency(p.price)}</td>
                    <td className={`num ${low ? 't-red' : ''}`}>
                      {p.stock.toLocaleString()}
                      {low && <span className="warn-mark" title="Low stock"> ⚠</span>}
                    </td>
                    <td>
                      {low ? <Badge variant="low">Low</Badge> : <Badge variant="ok">In stock</Badge>}
                    </td>
                    <td className="num">{currency(p.stock * p.price)}</td>
                    <td className="num">{p.bins.length}</td>
                    <td className="actions">
                      {can('inventory.manage') && (
                        <>
                          <button className="icon-btn" title="Edit" onClick={() => openEdit(p)}>✎</button>
                          <button className="icon-btn danger" title="Delete" onClick={() => setConfirmDelete(p)}>✕</button>
                        </>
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
          title={editing ? `Edit ${editing.sku}` : 'Add product'}
          onClose={closeModal}
          footer={
            <>
              <button className="btn btn-ghost" onClick={closeModal}>Cancel</button>
              <button className="btn btn-primary" form="product-form" type="submit">Save</button>
            </>
          }
        >
          <form id="product-form" className="form" onSubmit={submit}>
            {error && <div className="form-error">{error}</div>}
            <Field label="SKU">
              <input className={inputClass} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="SW-009" />
            </Field>
            <Field label="Name">
              <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Product name" />
            </Field>
            <Field label="Barcode (EAN / GTIN)" hint="What the scanner reads — works alongside SKU.">
              <input className={inputClass} value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="8712345600099" />
            </Field>
            <div className="form-row">
              <Field label="Category">
                <select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Price (RM)">
                <input className={inputClass} type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
            </div>
            <Field label="Reorder level" hint="Alert fires when stock falls at or below this level.">
              <input className={inputClass} type="number" min="0" value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} />
            </Field>
            {!editing && (
              <>
                <Field label="Opening quantity" hint="Set stock now, or leave 0 to add a product without stock.">
                  <input className={inputClass} type="number" min="0" value={form.initialQty} onChange={(e) => setForm({ ...form, initialQty: e.target.value })} placeholder="0" />
                </Field>
                {Number(form.initialQty) > 0 && (
                  <>
                    <Field label="Store in bin">
                      <select className={inputClass} value={form.binId} onChange={(e) => setForm({ ...form, binId: e.target.value })}>
                        <option value="">Choose a bin…</option>
                        {bins.map((b) => (
                          <option key={b.id} value={b.id}>{b.code} · {b.zoneName}</option>
                        ))}
                      </select>
                    </Field>
                    <div className="form-row">
                      <Field label="Lot no. (optional)">
                        <input className={inputClass} value={form.lotNo} onChange={(e) => setForm({ ...form, lotNo: e.target.value })} placeholder="e.g. L-2026-A" />
                      </Field>
                      <Field label="Expiry (optional)">
                        <input className={inputClass} type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} />
                      </Field>
                    </div>
                  </>
                )}
              </>
            )}
          </form>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Delete product"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => remove(confirmDelete.id)}>Delete</button>
            </>
          }
        >
          <p>
            Delete <strong>{confirmDelete.sku} · {confirmDelete.name}</strong> and remove all of its stock
            allocations? This also removes its movement history.
          </p>
        </Modal>
      )}
    </div>
  )
}
