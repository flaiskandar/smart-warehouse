import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import JsBarcode from 'jsbarcode'
import { useWarehouse } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { Modal, Badge, currency } from './ui.jsx'
import { api } from '../data/api.js'

function download(filename, content, type) {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function downloadCSV(filename, rows) {
  const csv = rows
    .map((r) =>
      r
        .map((c) => {
          const s = String(c)
          return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
        })
        .join(','),
    )
    .join('\n')
  download(filename, '\ufeff' + csv, 'text/csv;charset=utf-8')
}

export default function Reports() {
  const { state, dispatch, load } = useWarehouse()
  const { currentUser } = useAuth()
  const { products, zones, movements, orders, lots } = state
  const isAdmin = currentUser?.role === 'admin'

  const [labelModal, setLabelModal] = useState(false)
  const [labelSelection, setLabelSelection] = useState({})
  const [backupMsg, setBackupMsg] = useState('')
  const [restoreError, setRestoreError] = useState('')
  const fileRef = useRef(null)

  const valueOf = (p) => p.stock * p.price
  const totalValue = products.reduce((s, p) => s + valueOf(p), 0)

  const abc = useMemo(() => {
    const sorted = [...products].sort((a, b) => valueOf(b) - valueOf(a))
    let cum = 0
    return sorted.map((p) => {
      cum += valueOf(p)
      const pct = totalValue ? cum / totalValue : 0
      return { ...p, value: valueOf(p), cum: pct, cls: pct <= 0.8 ? 'A' : pct <= 0.95 ? 'B' : 'C' }
    })
  }, [products, totalValue])

  const turnover = useMemo(() => {
    const cutoff = Date.now() - 30 * 86400000
    const out = new Map()
    for (const mv of movements) {
      if (mv.type === 'outbound' && new Date(mv.date) >= cutoff) {
        out.set(mv.productId, (out.get(mv.productId) || 0) + mv.qty)
      }
    }
    return products
      .map((p) => {
        const shipped = out.get(p.id) || 0
        return {
          sku: p.sku,
          name: p.name,
          shipped,
          stock: p.stock,
          ratio: p.stock > 0 ? Math.round((shipped / p.stock) * 10) / 10 : 0,
        }
      })
      .sort((a, b) => b.shipped - a.shipped)
  }, [movements, products])

  const byZone = useMemo(() => {
    return zones.map((z) => {
      let value = 0
      for (const bin of z.bins) {
        for (const p of products) {
          const alloc = p.bins.find((b) => b.binId === bin.id)
          if (alloc) value += alloc.qty * p.price
        }
      }
      return { name: z.name, value }
    })
  }, [zones, products])

  const maxZoneValue = Math.max(1, ...byZone.map((z) => z.value))

  const exportInventory = () =>
    downloadCSV('inventory.csv', [
      ['SKU', 'Barcode', 'Name', 'Category', 'Price (RM)', 'Stock', 'Reorder level', 'Value (RM)'],
      ...products.map((p) => [p.sku, p.barcode, p.name, p.category, p.price, p.stock, p.reorderLevel, valueOf(p).toFixed(2)]),
    ])

  const exportMovements = () =>
    downloadCSV('movements.csv', [
      ['Ref', 'Type', 'SKU', 'Product', 'Qty', 'Bin', 'Date', 'Note', 'By'],
      ...movements.map((mv) => {
        const p = products.find((x) => x.id === mv.productId)
        const z = zones.flatMap((zz) => zz.bins).find((b) => b.id === mv.binId)
        return [mv.ref, mv.type, p?.sku || '', p?.name || '', mv.qty, z?.code || '', mv.date, mv.note, mv.by || '']
      }),
    ])

  const exportOrders = () =>
    downloadCSV('orders.csv', [
      ['Ref', 'Type', 'Counterparty', 'Status', 'Date', 'SKU', 'Product', 'Qty', 'Received/Shipped', 'Price (RM)'],
      ...orders.flatMap((o) =>
        o.lines.map((l) => {
          const p = products.find((x) => x.id === l.productId)
          return [o.ref, o.type, o.counterparty, o.status, o.date, p?.sku || '', p?.name || '', l.qty, l.received || l.shipped, l.price]
        }),
      ),
    ])

  const exportLots = () =>
    downloadCSV('lots.csv', [
      ['Lot', 'SKU', 'Product', 'Expiry', 'Remaining', 'Received'],
      ...lots.map((l) => {
        const p = products.find((x) => x.id === l.productId)
        return [l.lotNo, p?.sku || '', p?.name || '', l.expiry || '', l.qty, l.receivedAt]
      }),
    ])

  const exportBackup = async () => {
    setBackupMsg('')
    try {
      const data = await api('/export')
      download(`swissen-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), 'application/json')
      setBackupMsg('Backup exported.')
    } catch (err) {
      setBackupMsg(`Export failed: ${err.message}`)
    }
  }

  const restoreBackup = async (file) => {
    setRestoreError('')
    try {
      const text = await file.text()
      const data = JSON.parse(text)
      if (!data.state || !Array.isArray(data.state.products)) {
        setRestoreError('That file does not look like a Swissen backup.')
        return
      }
      await api('/restore', { method: 'POST', body: { data } })
      await load()
      setBackupMsg('Backup restored.')
    } catch (err) {
      setRestoreError(err.message)
    }
  }

  const openLabels = () => {
    const sel = {}
    for (const p of products) sel[p.id] = true
    setLabelSelection(sel)
    setLabelModal(true)
  }

  const labelProducts = products.filter((p) => labelSelection[p.id])
  const labelArea = useRef(null)

  useEffect(() => {
    if (!labelModal || !labelArea.current) return
    const nodes = labelArea.current.querySelectorAll('svg[data-barcode]')
    nodes.forEach((node) => {
      try {
        const value = node.getAttribute('data-barcode')
        JsBarcode(node, value, { format: 'EAN13', width: 2, height: 44, fontSize: 13, margin: 4, displayValue: true })
      } catch {
        // unsupported barcode — skip
      }
    })
  }, [labelModal, labelSelection])

  const printLabels = () => {
    setTimeout(() => window.print(), 50)
  }

  const resetData = () => {
    if (window.confirm('Reset ALL data back to the demo seed? This cannot be undone.')) {
      dispatch({ type: 'reset' })
    }
  }

  const abcCount = (cls) => abc.filter((x) => x.cls === cls).length

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Reports &amp; Backup</h1>
          <p className="sub">Analytics, exports, label printing and data protection.</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary-outline" onClick={openLabels}>🖨 Print labels</button>
        </div>
      </header>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>ABC classification</h3>
            <div className="legend">
              <span className="legend-item"><i className="dot dot-green" /> A · 80%</span>
              <span className="legend-item"><i className="dot dot-blue" /> B · 15%</span>
              <span className="legend-item"><i className="dot dot-purple" /> C · 5%</span>
            </div>
          </div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>SKU</th>
                <th>Name</th>
                <th className="num">Stock value</th>
                <th className="num">Share</th>
                <th>Class</th>
              </tr>
            </thead>
            <tbody>
              {abc.slice(0, 12).map((p) => (
                <tr key={p.id}>
                  <td className="mono">{p.sku}</td>
                  <td>{p.name}</td>
                  <td className="num">{currency(p.value)}</td>
                  <td className="num muted">{(p.cum * 100).toFixed(0)}%</td>
                  <td><Badge variant={p.cls === 'A' ? 'ok' : p.cls === 'B' ? 'blue' : 'slate'}>{p.cls}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="report-summary muted">
            A: {abcCount('A')} · B: {abcCount('B')} · C: {abcCount('C')} SKUs
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>Inventory value by zone</h3></div>
          <div className="bar-list">
            {byZone.map((z) => (
              <div className="bar-row" key={z.name}>
                <div className="bar-label">{z.name}</div>
                <div className="bar-track">
                  <div className="bar-fill" style={{ width: `${(z.value / maxZoneValue) * 100}%` }} />
                </div>
                <div className="bar-value mono">{currency(z.value)}</div>
              </div>
            ))}
          </div>

          <div className="card-head head-gap"><h3>Movement turnover · 30 days</h3></div>
          <table className="table table-sm">
            <thead>
              <tr>
                <th>SKU</th>
                <th className="num">Shipped</th>
                <th className="num">On hand</th>
                <th className="num">Turnover</th>
              </tr>
            </thead>
            <tbody>
              {turnover.slice(0, 8).map((t) => (
                <tr key={t.sku}>
                  <td className="mono">{t.sku} <span className="muted">· {t.name}</span></td>
                  <td className="num">{t.shipped}</td>
                  <td className="num">{t.stock}</td>
                  <td className="num">{t.ratio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h3>Export data</h3></div>
          <div className="export-grid">
            <button className="btn btn-ghost" onClick={exportInventory}>Inventory CSV</button>
            <button className="btn btn-ghost" onClick={exportMovements}>Movements CSV</button>
            <button className="btn btn-ghost" onClick={exportOrders}>Orders CSV</button>
            <button className="btn btn-ghost" onClick={exportLots}>Lots / Expiry CSV</button>
          </div>
          <p className="muted report-note">For a printable / PDF report, use your browser's print dialog (Ctrl+P) on this page.</p>
        </div>

        <div className="card">
          <div className="card-head"><h3>Backup &amp; restore</h3></div>
          {backupMsg && <div className="backup-msg">{backupMsg}</div>}
          {restoreError && <div className="form-error">{restoreError}</div>}
          {isAdmin ? (
            <>
              <div className="export-grid">
                <button className="btn btn-primary-outline" onClick={exportBackup}>Download backup (.json)</button>
                <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}>Restore from backup</button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) restoreBackup(f)
                  e.target.value = ''
                }}
              />
              <div className="export-grid head-gap">
                <button className="btn btn-ghost" onClick={resetData}>Restore demo data (reset)</button>
              </div>
              <p className="muted report-note">Backups contain a full snapshot of products, stock, orders, lots and users.</p>
            </>
          ) : (
            <p className="muted">Only a Manager can export or restore backups.</p>
          )}
        </div>
      </div>

      {labelModal && (
        <Modal
          title="Print barcode labels"
          onClose={() => setLabelModal(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setLabelModal(false)}>Cancel</button>
              <button className="btn btn-primary" onClick={printLabels}>
                Print {labelProducts.length} label{labelProducts.length === 1 ? '' : 's'}
              </button>
            </>
          }
        >
          <p className="muted report-note">Select the products to print shelf labels for. Labels render EAN-13 barcodes.</p>
          <div className="label-picker">
            {products.map((p) => (
              <label className="label-pick" key={p.id}>
                <input
                  type="checkbox"
                  checked={!!labelSelection[p.id]}
                  onChange={(e) => setLabelSelection({ ...labelSelection, [p.id]: e.target.checked })}
                />
                <span className="mono">{p.sku}</span>
                <span>{p.name}</span>
              </label>
            ))}
          </div>
        </Modal>
      )}

      {labelModal &&
        createPortal(
          <div className="print-only" ref={labelArea}>
            {labelProducts.map((p) => (
              <div className="label" key={p.id}>
                <div className="label-brand">SWISSEN</div>
                <div className="label-name">{p.name}</div>
                <svg data-barcode={p.barcode || p.sku} />
                <div className="label-code mono">{p.sku}</div>
                <div className="label-price">{currency(p.price)}</div>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
