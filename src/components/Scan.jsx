import { useEffect, useMemo, useRef, useState } from 'react'
import { useWarehouse, useBinUsage } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { EmptyState, PermissionNotice, inputClass } from './ui.jsx'
import CameraScan from './CameraScan.jsx'

let lineSeq = 0
const lineId = () => `ln-${Date.now().toString(36)}-${lineSeq++}`

function beep(ok) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = ok ? 1200 : 220
    gain.gain.value = 0.12
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + (ok ? 0.09 : 0.22))
  } catch {
    // audio unavailable — ignore
  }
}

function haptic(ok) {
  try {
    if (navigator.vibrate) navigator.vibrate(ok ? 25 : [80, 60, 80])
  } catch {
    // not supported
  }
}

export default function Scan() {
  const { state, dispatch } = useWarehouse()
  const { can } = useAuth()
  const { products, zones, lots, orders } = state
  const { usage, binMap } = useBinUsage(state)

  const [mode, setMode] = useState('inbound')
  const [pickOrderId, setPickOrderId] = useState('')
  const [lines, setLines] = useState([])
  const [pendingBin, setPendingBin] = useState('')
  const [status, setStatus] = useState({ kind: 'ok', msg: 'Ready — waiting for scan.' })
  const [lastScan, setLastScan] = useState(null)
  const [flash, setFlash] = useState(false)
  const [manual, setManual] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef(null)

  const openPickOrders = useMemo(
    () => orders.filter((o) => o.type === 'so' && o.status === 'open'),
    [orders],
  )
  const pickOrder = orders.find((o) => o.id === pickOrderId)

  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(false), 180)
    return () => clearTimeout(t)
  }, [flash])

  const allBins = useMemo(
    () => zones.flatMap((z) => z.bins.map((b) => ({ ...b, zoneName: z.name }))),
    [zones],
  )

  const findBin = (code) => {
    const c = code.replace(/^BIN[:\s]*/i, '').toUpperCase()
    return allBins.find((b) => b.code.toUpperCase() === c)
  }

  const findProduct = (code) => {
    const c = code.trim().toLowerCase()
    return products.find(
      (p) => p.barcode?.toLowerCase() === c || p.sku?.toLowerCase() === c,
    )
  }

  const allocQtyInBin = (product, binId) =>
    product?.bins.find((b) => b.binId === binId)?.qty || 0

  const pickBinFor = (product) => {
    if (mode !== 'inbound') {
      const withStock = product.bins.filter((b) => b.qty > 0)
      if (pendingBin && allocQtyInBin(product, pendingBin) > 0) return pendingBin
      return withStock[0]?.binId || ''
    }
    if (pendingBin) {
      const b = binMap.get(pendingBin)
      const free = b ? b.capacity - (usage.get(pendingBin) || 0) : 0
      if (free > 0) return pendingBin
    }
    const existing = product.bins.find((b) => {
      const bb = binMap.get(b.binId)
      return bb && bb.capacity - (usage.get(b.binId) || 0) > 0
    })
    if (existing) return existing.binId
    const anyFree = allBins.find((b) => b.capacity - (usage.get(b.id) || 0) > 0)
    return anyFree?.id || ''
  }

  const fefoLotFor = (productId) => {
    const today = new Date().toISOString().slice(0, 10)
    return (
      lots
        .filter((l) => l.productId === productId && l.qty > 0 && (!l.expiry || l.expiry.slice(0, 10) >= today))
        .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'))[0] || null
    )
  }

  const addLine = (entry) => {
    setLines((prev) => {
      const idx = prev.findIndex(
        (l) =>
          l.productId === entry.productId &&
          l.binId === entry.binId &&
          l.lineIdx === (entry.lineIdx ?? null),
      )
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 }
        return next
      }
      return [...prev, { id: lineId(), qty: 1, ...entry }]
    })
  }

  const success = (msg) => {
    setStatus({ kind: 'ok', msg })
    setFlash(true)
    beep(true)
    haptic(true)
  }

  const fail = (msg) => {
    setStatus({ kind: 'err', msg })
    beep(false)
    haptic(false)
  }

  const processCode = (raw) => {
    const code = String(raw || '').trim()
    if (!code) return
    setLastScan(code)

    const bin = findBin(code)
    if (bin) {
      setPendingBin(bin.id)
      success(`Bin ${bin.code} selected — ${bin.zoneName}`)
      return
    }

    const product = findProduct(code)
    if (!product) {
      fail(`No product or bin matches "${code}".`)
      return
    }

    if (mode === 'pick') {
      if (!pickOrder) {
        fail('Select a pick list order first.')
        return
      }
      const idx = pickOrder.lines.findIndex(
        (l) => l.productId === product.id && l.shipped < l.qty,
      )
      if (idx < 0) {
        fail(`${product.sku} is not on this pick list (or is already picked).`)
        return
      }
      const binId = pickBinFor(product)
      if (!binId) {
        fail(`${product.sku} has no stock to ship.`)
        return
      }
      const lot = fefoLotFor(product.id)
      addLine({ productId: product.id, binId, lineIdx: idx, lotId: lot?.id })
      const b = binMap.get(binId)
      success(`✓ ${product.name} → ${b ? b.code : '—'}${lot ? ` (lot ${lot.lotNo})` : ''}`)
      return
    }

    const binId = pickBinFor(product)
    if (!binId && mode === 'inbound') {
      fail(`${product.sku} scanned, but every bin is full.`)
      return
    }
    if (!binId && mode === 'outbound') {
      fail(`${product.sku} has no stock to ship.`)
      return
    }

    addLine({ productId: product.id, binId })
    const b = binMap.get(binId)
    success(`${mode === 'inbound' ? '+' : '−'} ${product.name} → ${b ? b.code : '—'}`)
  }

  const handleManual = (e) => {
    e.preventDefault()
    processCode(manual)
    setManual('')
    inputRef.current?.focus()
  }

  useEffect(() => {
    let buffer = ''
    let lastKey = 0
    const onKeyDown = (e) => {
      const t = e.target
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return
      }
      if (e.key === 'Enter') {
        if (buffer) {
          processCode(buffer)
          buffer = ''
        }
        return
      }
      if (e.key === 'Escape') {
        buffer = ''
        return
      }
      if (e.key.length === 1) {
        const now = Date.now()
        if (now - lastKey > 800) buffer = ''
        buffer += e.key
        lastKey = now
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const updateQty = (id, delta) => {
    setLines((prev) =>
      prev.map((l) => (l.id === id ? { ...l, qty: Math.max(1, l.qty + delta) } : l)),
    )
  }

  const setLineQty = (id, val) => {
    const n = Number(val)
    setLines((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, qty: Number.isFinite(n) && n > 0 ? Math.floor(n) : 1 } : l,
      ),
    )
  }

  const setLineBin = (id, binId) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, binId } : l)))
  }

  const removeLine = (id) => setLines((prev) => prev.filter((l) => l.id !== id))

  const submit = (e) => {
    e.preventDefault()
    setError('')
    const problems = []
    for (const l of lines) {
      const product = products.find((p) => p.id === l.productId)
      const b = binMap.get(l.binId)
      if (!b) {
        problems.push(`${product?.sku || '?'}: choose a bin.`)
        continue
      }
      if (mode === 'inbound') {
        const free = b.capacity - (usage.get(b.id) || 0)
        if (l.qty > free) {
          problems.push(`${product.sku} → ${b.code}: only ${free} free slots, need ${l.qty}.`)
        }
      } else if (mode === 'outbound') {
        const onBin = allocQtyInBin(product, l.binId)
        if (l.qty > onBin) {
          problems.push(`${product.sku} → ${b.code}: only ${onBin} on hand, need ${l.qty}.`)
        }
      } else if (mode === 'pick') {
        const line = pickOrder?.lines[l.lineIdx]
        const remaining = line ? line.qty - line.shipped : 0
        if (l.qty > remaining) {
          problems.push(`${product.sku}: pick list needs ${remaining}, scanned ${l.qty}.`)
        }
      }
    }
    if (problems.length) {
      setError(problems.join(' '))
      return
    }
    if (mode === 'pick' && pickOrder) {
      dispatch({
        type: 'fulfillOrder',
        orderId: pickOrder.id,
        picks: lines.map((l) => ({
          lineIdx: l.lineIdx,
          productId: l.productId,
          qty: l.qty,
          binId: l.binId,
          lotId: l.lotId,
        })),
      })
      setStatus({ kind: 'ok', msg: `${pickOrder.ref} fulfilled (${lines.length} pick line${lines.length > 1 ? 's' : ''}).` })
    } else {
      for (const l of lines) {
        dispatch({
          type: 'recordMovement',
          kind: mode,
          productId: l.productId,
          qty: l.qty,
          binId: l.binId,
          note: mode === 'inbound' ? 'Scanner receiving' : 'Scanner dispatch',
        })
      }
      setStatus({ kind: 'ok', msg: `${lines.length} line${lines.length > 1 ? 's' : ''} recorded (${mode}).` })
    }
    setLines([])
    setPendingBin('')
    setLastScan(null)
  }

  const totals = lines.reduce((s, l) => s + l.qty, 0)

  const switchMode = (m) => {
    setMode(m)
    setLines([])
    setError('')
    setPickOrderId(openPickOrders[0]?.id || '')
  }

  if (!can('movement.record')) {
    return (
      <div className="page">
        <header className="page-head">
          <div>
            <h1>Barcode Scan</h1>
            <p className="sub">Receive and dispatch items by scanning barcodes.</p>
          </div>
        </header>
        <div className="card notice-card">
          <PermissionNotice title="No access to operations">
            Recording inbound / outbound requires an Operator or Manager account. You are signed in
            with read-only access.
          </PermissionNotice>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Barcode Scan</h1>
          <p className="sub">
            Works with any USB scanner, or scan straight from your phone or desktop camera.
            Scan a bin to set its target.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary-outline" onClick={() => setCameraOpen(true)}>
            📷 Camera scan
          </button>
        </div>
      </header>

      <div className="grid-scan">
        <div className="card scan-pad">
          <div className="seg seg-block seg-big">
            {['inbound', 'outbound', 'pick'].map((t) => (
              <button
                key={t}
                type="button"
                className={`seg-item ${mode === t ? 'active' : ''}`}
                onClick={() => switchMode(t)}
              >
                {t === 'inbound' ? '+ Inbound' : t === 'outbound' ? '− Outbound' : '✓ Pick list'}
              </button>
            ))}
          </div>

          {mode === 'pick' && (
            <select
              className={`${inputClass} pick-list-select`}
              value={pickOrderId}
              onChange={(e) => { setPickOrderId(e.target.value); setLines([]) }}
            >
              {openPickOrders.length === 0 && <option value="">No open sales orders</option>}
              {openPickOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.ref} · {o.counterparty} · {o.lines.reduce((s, l) => s + (l.qty - l.shipped), 0)} to pick
                </option>
              ))}
            </select>
          )}

          <div className={`scan-status scan-status-${status.kind}`}>
            <span className="scan-status-dot" />
            <span>{status.msg}</span>
          </div>

          <div className={`scan-preview ${flash ? 'scan-flash' : ''}`}>
            <svg viewBox="0 0 24 24" width="40" height="40" className="scan-icon" aria-hidden="true">
              <path d="M3 7v10h2V7H3zm4 0v10h2V7H7zm4 0v10h2V7h-2zm4 0v10h2V7h-2zm4 0v10h2V7h-2z" fill="currentColor" />
            </svg>
            {lastScan ? (
              <div>
                <div className="scan-preview-code mono">{lastScan}</div>
                <div className="scan-preview-note">
                  {pendingBin
                    ? `Next product goes to ${binMap.get(pendingBin)?.code || '—'}`
                    : mode === 'pick'
                      ? 'Wrong items are rejected — only order lines can be scanned.'
                      : 'Scan a bin code to fix a destination'}
                </div>
              </div>
            ) : (
              <div>
                <div className="scan-preview-title">Waiting for scan…</div>
                <div className="scan-preview-note">USB scanners work instantly — just scan. No field to click.</div>
              </div>
            )}
          </div>

          <form className="scan-manual" onSubmit={handleManual}>
            <input
              ref={inputRef}
              className={inputClass}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Type or scan a product barcode / SKU / bin code…"
              autoComplete="off"
              spellCheck="false"
            />
            <button className="btn btn-primary" type="submit">Go</button>
          </form>

          <div className="scan-hints">
            <span>• Product: EAN / SKU</span>
            <span>• Bin: bin code (e.g. <code>A-01</code> or <code>BIN:A-01</code>)</span>
            {mode === 'pick' && <span>• Pick list: only order items accepted</span>}
          </div>
        </div>

        <div className="card scan-session">
          <div className="card-head">
            <h3>
              Scan session —{' '}
              {mode === 'pick' && pickOrder ? `${pickOrder.ref} (pick list)` : mode}
            </h3>
            <span className="session-count">{lines.length} line{lines.length === 1 ? '' : 's'} · {totals} units</span>
          </div>

          {error && <div className="form-error scan-error">{error}</div>}

          {lines.length === 0 ? (
            <EmptyState
              icon="⇄"
              title="No items scanned yet"
              message={
                mode === 'pick'
                  ? 'Select a sales order and scan its products to build the pick.'
                  : `Scan products to build this ${mode} order, then hit Record.`
              }
            />
          ) : (
            <>
              <div className="scan-lines">
                {lines.map((l) => {
                  const p = products.find((x) => x.id === l.productId)
                  const lot = l.lotId ? lots.find((x) => x.id === l.lotId) : null
                  return (
                    <div className="scan-line" key={l.id}>
                      <div className="scan-line-main">
                        <div className="cell-title">{p?.name || '—'}</div>
                        <div className="cell-sub mono">
                          {p?.sku} · {p?.barcode}
                          {lot ? ` · ${lot.lotNo}` : ''}
                        </div>
                      </div>
                      <div className="scan-line-qty">
                        <button className="qty-btn" onClick={() => updateQty(l.id, -1)}>−</button>
                        <input
                          className="qty-input"
                          type="number"
                          min="1"
                          value={l.qty}
                          onChange={(e) => setLineQty(l.id, e.target.value)}
                        />
                        <button className="qty-btn" onClick={() => updateQty(l.id, 1)}>+</button>
                      </div>
                      <select
                        className="bin-pick"
                        value={l.binId}
                        onChange={(e) => setLineBin(l.id, e.target.value)}
                        title="Destination / source bin"
                      >
                        {allBins.map((bb) => {
                          const free = bb.capacity - (usage.get(bb.id) || 0)
                          return (
                            <option key={bb.id} value={bb.id}>
                              {bb.code} · {bb.zoneName}
                              {mode === 'inbound' ? ` · ${free} free` : ''}
                            </option>
                          )
                        })}
                      </select>
                      <button className="icon-btn danger" onClick={() => removeLine(l.id)}>✕</button>
                    </div>
                  )
                })}
              </div>
              <button className="btn btn-primary btn-block" onClick={submit}>
                {mode === 'pick' ? 'Fulfill pick list' : `Record ${lines.length} line${lines.length === 1 ? '' : 's'}`} · {totals} units
              </button>
            </>
          )}
        </div>
      </div>

      {cameraOpen && (
        <CameraScan
          onClose={() => setCameraOpen(false)}
          onDetected={(code) => {
            setCameraOpen(false)
            processCode(code)
          }}
        />
      )}
    </div>
  )
}
