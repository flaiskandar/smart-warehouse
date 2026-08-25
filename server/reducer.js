import bcrypt from 'bcryptjs'
import { createSeedState } from './seed.js'
import { ROLE_PERMS } from './auth.js'

export class AppError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export class ValidationError extends AppError {
  constructor(message) {
    super(400, message)
  }
}
export class PermissionError extends AppError {
  constructor(message) {
    super(403, message || 'You do not have permission for this action.')
  }
}
export class NotFoundError extends AppError {
  constructor(message) {
    super(404, message)
  }
}

const PERMS = {
  addProduct: 'inventory.manage',
  updateProduct: 'inventory.manage',
  deleteProduct: 'inventory.manage',
  addZone: 'zones.manage',
  updateZone: 'zones.manage',
  addBin: 'zones.manage',
  addSite: 'zones.manage',
  updateSite: 'zones.manage',
  addUser: 'users.manage',
  updateUser: 'users.manage',
  deleteUser: 'users.manage',
  reset: 'users.manage',
  recordMovement: 'movement.record',
  deleteMovement: 'movement.reverse',
  addOrder: 'movement.record',
  updateOrder: 'movement.record',
  deleteOrder: 'movement.record',
  receiveOrderLine: 'movement.record',
  shipOrderLine: 'movement.record',
  fulfillOrder: 'movement.record',
  saveCount: 'movement.record',
  logTemp: 'movement.record',
}

export function requirePerm(actionType, role) {
  const needed = PERMS[actionType]
  if (!needed) throw new NotFoundError(`Unknown action type: ${actionType}`)
  if (role && ROLE_PERMS[role] && ROLE_PERMS[role].includes(needed)) return
  throw new PermissionError()
}

export const uid = (prefix) =>
  `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

function refNumber(type, movements) {
  const max = movements.reduce((m, mv) => {
    const n = parseInt(mv.ref.split('-').pop(), 10)
    return Number.isFinite(n) ? Math.max(m, n) : m
  }, 4000)
  const tag = type === 'inbound' ? 'IN' : type === 'adjustment' ? 'ADJ' : 'OUT'
  return `SW-${tag}-${max + 1}`
}

function orderRef(type, orders) {
  const max = orders.reduce((m, o) => {
    const n = parseInt(o.ref.split('-').pop(), 10)
    return Number.isFinite(n) ? Math.max(m, n) : m
  }, 0)
  return `${type === 'po' ? 'PO' : 'SO'}-${String(max + 1).padStart(4, '0')}`
}

function countRef(counts) {
  const max = counts.reduce((m, c) => {
    const n = parseInt(c.ref.split('-').pop(), 10)
    return Number.isFinite(n) ? Math.max(m, n) : m
  }, 0)
  return `CC-${String(max + 1).padStart(4, '0')}`
}

function binUsage(state) {
  const usage = new Map()
  for (const p of state.products) {
    for (const alloc of p.bins) {
      usage.set(alloc.binId, (usage.get(alloc.binId) || 0) + alloc.qty)
    }
  }
  return usage
}

function findBin(state, binId) {
  for (const zone of state.zones) {
    const bin = zone.bins.find((b) => b.id === binId)
    if (bin) return { zone, bin }
  }
  return null
}

function touchProduct(product, binId, delta) {
  if (delta === 0) return product
  const bins = [...product.bins]
  const idx = bins.findIndex((b) => b.binId === binId)
  if (idx >= 0) {
    const next = { ...bins[idx], qty: bins[idx].qty + delta }
    bins[idx] = next
    if (next.qty <= 0) bins.splice(idx, 1)
  } else if (delta > 0) {
    bins.push({ binId, qty: delta })
  }
  return { ...product, bins, stock: product.stock + delta }
}

function takeFromBins(product, qty, preferredBinId) {
  const chunks = []
  let need = qty
  const bins = [...product.bins].sort((a, b) => {
    if (a.binId === preferredBinId) return -1
    if (b.binId === preferredBinId) return 1
    return 0
  })
  for (const alloc of bins) {
    if (need <= 0) break
    if (alloc.qty <= 0) continue
    const take = Math.min(need, alloc.qty)
    chunks.push({ binId: alloc.binId, qty: take })
    need -= take
  }
  return need > 0 ? null : chunks
}

const todayStr = () => new Date().toISOString().slice(0, 10)
const notExpired = (lot) => (lot.expiry ? lot.expiry.slice(0, 10) >= todayStr() : true)

function applyLot(state, lot, delta) {
  const lots = state.lots.map((l) => {
    if (l.id !== lot.id) return l
    const next = { ...l, qty: l.qty + delta }
    return next
  })
  return { ...state, lots }
}

function fefoLotsFor(state, productId, qty) {
  const lots = state.lots
    .filter((l) => l.productId === productId && l.qty > 0 && notExpired(l))
    .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999'))
  let need = qty
  const used = []
  for (const lot of lots) {
    if (need <= 0) break
    const take = Math.min(need, lot.qty)
    used.push({ lot, take })
    need -= take
  }
  return need > 0 ? [] : used
}

function makeMovement(mv) {
  return {
    id: uid('mv'),
    ref: mv.ref,
    type: mv.type,
    productId: mv.productId,
    qty: mv.qty,
    binId: mv.binId,
    date: new Date().toISOString(),
    note: mv.note || (mv.type === 'inbound' ? 'Supplier delivery' : 'Customer order'),
    status: 'completed',
    orderId: mv.orderId,
    lotId: mv.lotId,
    by: mv.by,
  }
}

function recordInbound(state, action, actor, order) {
  const product = state.products.find((p) => p.id === action.productId)
  if (!product) throw new NotFoundError('Product not found.')
  const qty = Number(action.qty)
  if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Enter a valid quantity.')
  const bin = findBin(state, action.binId)
  if (!bin) throw new NotFoundError('Bin not found.')
  const usage = binUsage(state).get(bin.bin.id) || 0
  if (usage + qty > bin.bin.capacity) {
    throw new ValidationError(
      `Bin ${bin.bin.code} only has ${bin.bin.capacity - usage} free slots.`,
    )
  }
  const ref = refNumber('inbound', state.movements)
  let next = { ...state }
  next = {
    ...next,
    products: next.products.map((p) =>
      p.id === product.id ? touchProduct(p, action.binId, qty) : p,
    ),
    movements: [
      makeMovement({
        type: 'inbound',
        ref,
        productId: product.id,
        qty,
        binId: action.binId,
        note: order ? `Received against ${order.ref}` : (action.note || 'Supplier delivery'),
        orderId: order ? order.id : undefined,
        by: actor?.name,
      }),
      ...state.movements,
    ],
  }
  if (action.lotNo && String(action.lotNo).trim()) {
    const lotNo = String(action.lotNo).trim()
    const existing = next.lots.find((l) => l.productId === product.id && l.lotNo === lotNo)
    if (existing) {
      next = applyLot(next, existing, qty)
    } else {
      next = {
        ...next,
        lots: [
          {
            id: uid('lot'),
            productId: product.id,
            lotNo,
            expiry: action.expiry || null,
            qty,
            receivedAt: new Date().toISOString(),
          },
          ...next.lots,
        ],
      }
    }
  }
  return next
}

function recordOutbound(state, action, actor, order) {
  const product = state.products.find((p) => p.id === action.productId)
  if (!product) throw new NotFoundError('Product not found.')
  const qty = Number(action.qty)
  if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Enter a valid quantity.')
  if (qty > product.stock) {
    throw new ValidationError(`Only ${product.stock} units of ${product.sku} on hand.`)
  }
  let lot = null
  if (action.lotId) {
    lot = state.lots.find((l) => l.id === action.lotId)
    if (!lot) throw new NotFoundError('Lot not found.')
    if (lot.productId !== product.id) throw new ValidationError('Lot does not belong to this product.')
    if (!notExpired(lot)) throw new ValidationError('This lot has expired and cannot be shipped.')
    if (lot.qty < qty) throw new ValidationError(`Only ${lot.qty} units available from lot ${lot.lotNo}.`)
  }
  const chunks = takeFromBins(product, qty, action.binId)
  if (!chunks) throw new ValidationError(`Only ${product.stock} units of ${product.sku} on hand.`)
  const ref = refNumber('outbound', state.movements)
  let next = { ...state }
  for (const chunk of chunks) {
    next = {
      ...next,
      products: next.products.map((p) =>
        p.id === product.id ? touchProduct(p, chunk.binId, -chunk.qty) : p,
      ),
      movements: [
        makeMovement({
          type: 'outbound',
          ref,
          productId: product.id,
          qty: chunk.qty,
          binId: chunk.binId,
          note: order ? `Shipped against ${order.ref}` : (action.note || 'Customer order'),
          orderId: order ? order.id : undefined,
          lotId: lot ? lot.id : undefined,
          by: actor?.name,
        }),
        ...next.movements,
      ],
    }
  }
  if (lot) {
    next = applyLot(next, lot, -qty)
  } else {
    const auto = fefoLotsFor(state, product.id, qty)
    if (auto.length) {
      for (const { lot: l, take } of auto) {
        next = applyLot(next, l, -take)
      }
    }
  }
  return next
}

export function reducer(state, action, actor) {
  switch (action.type) {
    case 'reset':
      return createSeedState()

    case 'addProduct': {
      const p = action.product || {}
      if (!p.sku || !p.name) throw new ValidationError('SKU and name are required.')
      if (state.products.some((x) => x.sku.toLowerCase() === String(p.sku).trim().toLowerCase())) {
        throw new ValidationError(`SKU ${p.sku} already exists.`)
      }
      const qty = Number(p.initialQty) || 0
      let bins = []
      let stock = 0
      if (qty > 0) {
        if (!p.binId) throw new ValidationError('Choose a bin to store the opening stock.')
        const bin = findBin(state, p.binId)
        if (!bin) throw new NotFoundError('Bin not found.')
        const usage = binUsage(state).get(bin.bin.id) || 0
        if (usage + qty > bin.bin.capacity) {
          throw new ValidationError(`Bin ${bin.bin.code} only has ${bin.bin.capacity - usage} free slots.`)
        }
        bins = [{ binId: bin.bin.id, qty }]
        stock = qty
      }
      const id = uid('p')
      const product = {
        id,
        sku: p.sku,
        barcode: p.barcode || '',
        name: p.name,
        category: p.category || 'General',
        price: Number(p.price) || 0,
        reorderLevel: Number(p.reorderLevel) || 0,
        stock,
        bins,
      }
      let next = { ...state, products: [...state.products, product] }
      if (qty > 0) {
        const ref = refNumber('inbound', state.movements)
        next = {
          ...next,
          movements: [
            makeMovement({
              type: 'inbound',
              ref,
              productId: id,
              qty,
              binId: p.binId,
              note: 'Opening stock',
              by: actor?.name,
            }),
            ...next.movements,
          ],
        }
        if (p.lotNo && String(p.lotNo).trim()) {
          next = {
            ...next,
            lots: [
              {
                id: uid('lot'),
                productId: id,
                lotNo: String(p.lotNo).trim(),
                expiry: p.expiry || null,
                qty,
                receivedAt: new Date().toISOString(),
              },
              ...next.lots,
            ],
          }
        }
      }
      return next
    }

    case 'updateProduct': {
      const id = action.product?.id
      const exists = state.products.some((p) => p.id === id)
      if (!exists) throw new NotFoundError('Product not found.')
      return {
        ...state,
        products: state.products.map((p) =>
          p.id === id
            ? { ...p, ...action.product, id, stock: p.stock, bins: p.bins }
            : p,
        ),
      }
    }

    case 'deleteProduct': {
      if (!state.products.some((p) => p.id === action.id)) throw new NotFoundError('Product not found.')
      return {
        ...state,
        products: state.products.filter((p) => p.id !== action.id),
        movements: state.movements.filter((mv) => mv.productId !== action.id),
        lots: state.lots.filter((l) => l.productId !== action.id),
      }
    }

    case 'addZone': {
      const z = action.zone || {}
      if (!z.name) throw new ValidationError('Zone name is required.')
      const zone = {
        id: uid('z'),
        name: z.name,
        type: z.type || 'storage',
        siteId: z.siteId || state.sites[0]?.id || null,
        bins: [],
      }
      return { ...state, zones: [...state.zones, zone] }
    }

    case 'updateZone': {
      if (!state.zones.some((z) => z.id === action.zone?.id)) throw new NotFoundError('Zone not found.')
      return {
        ...state,
        zones: state.zones.map((z) =>
          z.id === action.zone.id ? { ...z, ...action.zone, id: z.id, bins: z.bins } : z,
        ),
      }
    }

    case 'addBin': {
      const zone = state.zones.find((z) => z.id === action.zoneId)
      if (!zone) throw new NotFoundError('Zone not found.')
      if (!action.bin?.code) throw new ValidationError('Bin code is required.')
      if (zone.bins.some((b) => b.code.toLowerCase() === String(action.bin.code).trim().toLowerCase())) {
        throw new ValidationError(`Bin ${action.bin.code} already exists in this zone.`)
      }
      const bin = {
        id: uid('bin'),
        code: action.bin.code,
        capacity: Number(action.bin.capacity) || 100,
      }
      return {
        ...state,
        zones: state.zones.map((z) => (z.id === zone.id ? { ...z, bins: [...z.bins, bin] } : z)),
      }
    }

    case 'addSite': {
      if (!action.site?.name) throw new ValidationError('Site name is required.')
      const site = { id: uid('site'), code: action.site.code || 'SITE', name: action.site.name }
      return { ...state, sites: [...state.sites, site] }
    }

    case 'updateSite': {
      if (!state.sites.some((s) => s.id === action.site?.id)) throw new NotFoundError('Site not found.')
      return {
        ...state,
        sites: state.sites.map((s) => (s.id === action.site.id ? { ...s, ...action.site, id: s.id } : s)),
      }
    }

    case 'recordMovement': {
      if (action.kind === 'inbound') return recordInbound(state, action, actor)
      if (action.kind === 'outbound') return recordOutbound(state, action, actor)
      throw new ValidationError('Unknown movement kind.')
    }

    case 'deleteMovement': {
      const mv = state.movements.find((m) => m.id === action.id)
      if (!mv) throw new NotFoundError('Movement not found.')
      let next = {
        ...state,
        products: state.products.map((p) =>
          p.id === mv.productId
            ? touchProduct(p, mv.binId, mv.type === 'inbound' ? -mv.qty : mv.qty)
            : p,
        ),
        movements: state.movements.filter((m) => m.id !== action.id),
      }
      if (mv.lotId && mv.type === 'outbound') {
        const lot = state.lots.find((l) => l.id === mv.lotId)
        if (lot) next = applyLot(next, lot, mv.qty)
      }
      return next
    }

    case 'addOrder': {
      const { orderType, counterparty, lines } = action
      if (orderType !== 'po' && orderType !== 'so') throw new ValidationError('Order type must be PO or SO.')
      if (!counterparty || !String(counterparty).trim()) throw new ValidationError('Counterparty is required.')
      if (!Array.isArray(lines) || !lines.length) throw new ValidationError('Add at least one line.')
      for (const line of lines) {
        if (!state.products.some((p) => p.id === line.productId)) {
          throw new ValidationError('Order references a product that does not exist.')
        }
        const q = Number(line.qty)
        if (!Number.isFinite(q) || q <= 0) throw new ValidationError('Line quantities must be positive.')
      }
      const order = {
        id: uid('o'),
        type: orderType,
        ref: orderRef(orderType, state.orders),
        counterparty: String(counterparty).trim(),
        status: 'open',
        date: new Date().toISOString(),
        lines: lines.map((line) => ({
          productId: line.productId,
          qty: Number(line.qty),
          price: Number(line.price) || 0,
          received: 0,
          shipped: 0,
        })),
        by: actor?.name,
      }
      return { ...state, orders: [order, ...state.orders] }
    }

    case 'updateOrder': {
      const order = state.orders.find((o) => o.id === action.orderId)
      if (!order) throw new NotFoundError('Order not found.')
      const patch = {}
      if (action.patch?.counterparty !== undefined) patch.counterparty = action.patch.counterparty
      if (action.patch?.status !== undefined) {
        if (!['open', 'closed'].includes(action.patch.status)) throw new ValidationError('Invalid order status.')
        patch.status = action.patch.status
      }
      return {
        ...state,
        orders: state.orders.map((o) => (o.id === order.id ? { ...o, ...patch } : o)),
      }
    }

    case 'deleteOrder': {
      const order = state.orders.find((o) => o.id === action.orderId)
      if (!order) throw new NotFoundError('Order not found.')
      if (state.movements.some((mv) => mv.orderId === order.id)) {
        throw new ValidationError('Cannot delete an order that has movements against it.')
      }
      if (order.status === 'closed') throw new ValidationError('Cannot delete a closed order.')
      return { ...state, orders: state.orders.filter((o) => o.id !== order.id) }
    }

    case 'receiveOrderLine': {
      const order = state.orders.find((o) => o.id === action.orderId)
      if (!order) throw new NotFoundError('Order not found.')
      if (order.type !== 'po') throw new ValidationError('Reception only applies to purchase orders.')
      if (order.status !== 'open') throw new ValidationError('Order is not open for reception.')
      const line = order.lines[action.lineIdx]
      if (!line) throw new NotFoundError('Order line not found.')
      const qty = Number(action.qty)
      if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Enter a valid quantity.')
      if (line.received + qty > line.qty) {
        throw new ValidationError(
          `Receiving ${line.received + qty} exceeds the ${line.qty} ordered for this line.`,
        )
      }
      const next = recordInbound(
        state,
        { productId: line.productId, qty, binId: action.binId, lotNo: action.lotNo, expiry: action.expiry },
        actor,
        order,
      )
      const lines = order.lines.map((l, i) => (i === action.lineIdx ? { ...l, received: l.received + qty } : l))
      const allReceived = lines.every((l) => l.received >= l.qty)
      return {
        ...next,
        orders: next.orders.map((o) =>
          o.id === order.id ? { ...o, lines, status: allReceived ? 'received' : o.status } : o,
        ),
      }
    }

    case 'shipOrderLine': {
      const order = state.orders.find((o) => o.id === action.orderId)
      if (!order) throw new NotFoundError('Order not found.')
      if (order.type !== 'so') throw new ValidationError('Shipping only applies to sales orders.')
      if (order.status !== 'open') throw new ValidationError('Order is not open for shipping.')
      const line = order.lines[action.lineIdx]
      if (!line) throw new NotFoundError('Order line not found.')
      const qty = Number(action.qty)
      if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Enter a valid quantity.')
      if (line.shipped + qty > line.qty) {
        throw new ValidationError(
          `Shipping ${line.shipped + qty} exceeds the ${line.qty} ordered for this line.`,
        )
      }
      const next = recordOutbound(
        state,
        { productId: line.productId, qty, binId: action.binId, lotId: action.lotId },
        actor,
        order,
      )
      const lines = order.lines.map((l, i) => (i === action.lineIdx ? { ...l, shipped: l.shipped + qty } : l))
      const allShipped = lines.every((l) => l.shipped >= l.qty)
      return {
        ...next,
        orders: next.orders.map((o) =>
          o.id === order.id ? { ...o, lines, status: allShipped ? 'closed' : o.status } : o,
        ),
      }
    }

    case 'fulfillOrder': {
      const order = state.orders.find((o) => o.id === action.orderId)
      if (!order) throw new NotFoundError('Order not found.')
      if (order.type !== 'so') throw new ValidationError('Fulfillment only applies to sales orders.')
      if (order.status !== 'open') throw new ValidationError('Order is not open for fulfillment.')
      const picks = action.picks || []
      if (!picks.length) throw new ValidationError('No picks provided.')
      let next = state
      const shippedPerLine = [...order.lines].map((l) => l.shipped)
      for (const pick of picks) {
        const line = order.lines[pick.lineIdx]
        if (!line) throw new ValidationError('Pick references an unknown order line.')
        if (pick.productId !== line.productId) {
          throw new ValidationError(
            `Wrong item picked — ${pick.productId} does not match the order line product.`,
          )
        }
        const qty = Number(pick.qty)
        if (!Number.isFinite(qty) || qty <= 0) throw new ValidationError('Pick quantity must be positive.')
        if (shippedPerLine[pick.lineIdx] + qty > line.qty) {
          throw new ValidationError(
            `Shipping ${shippedPerLine[pick.lineIdx] + qty} exceeds the ${line.qty} ordered for line ${pick.lineIdx + 1}.`,
          )
        }
        next = recordOutbound(
          next,
          { productId: line.productId, qty, binId: pick.binId, lotId: pick.lotId },
          actor,
          order,
        )
        shippedPerLine[pick.lineIdx] += qty
      }
      const lines = order.lines.map((l, i) => ({ ...l, shipped: shippedPerLine[i] }))
      const allShipped = lines.every((l) => l.shipped >= l.qty)
      return {
        ...next,
        orders: next.orders.map((o) =>
          o.id === order.id ? { ...o, lines, status: allShipped ? 'closed' : o.status } : o,
        ),
      }
    }

    case 'saveCount': {
      const zone = state.zones.find((z) => z.id === action.zoneId)
      if (!zone) throw new NotFoundError('Zone not found.')
      if (!Array.isArray(action.items) || !action.items.length) {
        throw new ValidationError('Add at least one counted item.')
      }
      const items = []
      for (const item of action.items) {
        const product = state.products.find((p) => p.id === item.productId)
        if (!product) throw new NotFoundError('Count references an unknown product.')
        if (!findBin(state, item.binId)) throw new NotFoundError('Count references an unknown bin.')
        const counted = Number(item.counted)
        if (!Number.isFinite(counted) || counted < 0) throw new ValidationError('Counted must be a non-negative number.')
        const expected = product.bins.find((b) => b.binId === item.binId)?.qty || 0
        items.push({ productId: product.id, binId: item.binId, expected, counted, diff: counted - expected })
      }
      const ref = countRef(state.counts)
      let next = {
        ...state,
        counts: [
          {
            id: uid('cc'),
            ref,
            zoneId: zone.id,
            status: action.apply ? 'applied' : 'saved',
            ts: new Date().toISOString(),
            by: actor?.name,
            items,
          },
          ...state.counts,
        ],
      }
      if (action.apply) {
        const adjustments = items.filter((i) => i.diff !== 0)
        for (const item of adjustments) {
          next = {
            ...next,
            products: next.products.map((p) =>
              p.id === item.productId ? touchProduct(p, item.binId, item.diff) : p,
            ),
            movements: [
              makeMovement({
                type: 'adjustment',
                ref: refNumber('adjustment', next.movements),
                productId: item.productId,
                qty: Math.abs(item.diff),
                binId: item.binId,
                note: `Cycle count adjustment (${ref})`,
                by: actor?.name,
              }),
              ...next.movements,
            ],
          }
        }
      }
      return next
    }

    case 'logTemp': {
      const zone = state.zones.find((z) => z.id === action.zoneId)
      if (!zone) throw new NotFoundError('Zone not found.')
      if (zone.type !== 'cold') throw new ValidationError('Temperature logging is only available for cold zones.')
      const temp = Number(action.temp)
      if (!Number.isFinite(temp) || temp < -50 || temp > 60) throw new ValidationError('Enter a valid temperature.')
      const tempLog = {
        id: uid('t'),
        zoneId: zone.id,
        temp,
        ts: new Date().toISOString(),
        by: actor?.name,
      }
      return { ...state, temps: [tempLog, ...state.temps].slice(0, 500) }
    }

    case 'addUser': {
      const u = action.user || {}
      const username = String(u.username || '').trim().toLowerCase()
      const name = String(u.name || '').trim()
      const password = String(u.password || '')
      if (!username || !name) throw new ValidationError('Username and name are required.')
      if (password.length < 4) throw new ValidationError('Password must be at least 4 characters.')
      if (!['admin', 'operator', 'viewer'].includes(u.role)) throw new ValidationError('Invalid role.')
      if (state.users.some((x) => x.username.toLowerCase() === username)) {
        throw new ValidationError('Username already exists.')
      }
      const user = {
        id: uid('u'),
        username,
        name,
        role: u.role,
        active: true,
        password_hash: bcrypt.hashSync(password, 10),
      }
      return { ...state, users: [...state.users, user] }
    }

    case 'updateUser': {
      const user = state.users.find((x) => x.id === action.user?.id)
      if (!user) throw new NotFoundError('User not found.')
      const patch = { ...action.user }
      delete patch.id
      if (patch.role !== undefined && !['admin', 'operator', 'viewer'].includes(patch.role)) {
        throw new ValidationError('Invalid role.')
      }
      if (patch.active === false && user.id === actor?.id) {
        throw new ValidationError('You cannot deactivate your own account.')
      }
      if (patch.role !== undefined && patch.role !== user.role && user.id === actor?.id) {
        throw new ValidationError('You cannot change your own role.')
      }
      if (patch.username !== undefined) {
        const uname = String(patch.username).trim().toLowerCase()
        if (!uname) throw new ValidationError('Username is required.')
        if (state.users.some((x) => x.username.toLowerCase() === uname && x.id !== user.id)) {
          throw new ValidationError('Username already exists.')
        }
        patch.username = uname
      }
      if (patch.password) patch.password_hash = bcrypt.hashSync(patch.password, 10)
      delete patch.password
      return {
        ...state,
        users: state.users.map((x) => (x.id === user.id ? { ...x, ...patch } : x)),
      }
    }

    case 'deleteUser': {
      const user = state.users.find((x) => x.id === action.id)
      if (!user) throw new NotFoundError('User not found.')
      if (user.id === actor?.id) throw new ValidationError('You cannot delete your own account.')
      const admins = state.users.filter((x) => x.role === 'admin' && x.active)
      if (user.role === 'admin' && admins.length <= 1) {
        throw new ValidationError('Cannot delete the last active admin account.')
      }
      return { ...state, users: state.users.filter((x) => x.id !== action.id) }
    }

    default:
      throw new NotFoundError(`Unknown action type: ${action?.type}`)
  }
}

export function summarizeAction(action) {
  const t = action?.type
  const pick = (x) => (x === undefined || x === null ? '—' : String(x))
  switch (t) {
    case 'recordMovement':
      return { kind: pick(action.kind), productId: pick(action.productId), qty: pick(action.qty), binId: pick(action.binId) }
    case 'deleteMovement':
      return { movementId: pick(action.id) }
    case 'addProduct':
      return { sku: pick(action.product?.sku), name: pick(action.product?.name) }
    case 'updateProduct':
      return { id: pick(action.product?.id) }
    case 'deleteProduct':
      return { id: pick(action.id) }
    case 'addZone':
      return { name: pick(action.zone?.name) }
    case 'updateZone':
      return { id: pick(action.zone?.id) }
    case 'addBin':
      return { zoneId: pick(action.zoneId), code: pick(action.bin?.code) }
    case 'addSite':
      return { name: pick(action.site?.name) }
    case 'updateSite':
      return { id: pick(action.site?.id) }
    case 'addOrder':
      return { type: pick(action.orderType), counterparty: pick(action.counterparty), lines: action.lines?.length || 0 }
    case 'updateOrder':
      return { orderId: pick(action.orderId) }
    case 'deleteOrder':
      return { orderId: pick(action.orderId) }
    case 'receiveOrderLine':
      return { orderId: pick(action.orderId), line: pick(action.lineIdx), qty: pick(action.qty) }
    case 'shipOrderLine':
      return { orderId: pick(action.orderId), line: pick(action.lineIdx), qty: pick(action.qty) }
    case 'fulfillOrder':
      return { orderId: pick(action.orderId), picks: action.picks?.length || 0 }
    case 'saveCount':
      return { zoneId: pick(action.zoneId), items: action.items?.length || 0, apply: !!action.apply }
    case 'logTemp':
      return { zoneId: pick(action.zoneId), temp: pick(action.temp) }
    case 'addUser':
      return { username: pick(action.user?.username) }
    case 'updateUser':
      return { id: pick(action.user?.id) }
    case 'deleteUser':
      return { id: pick(action.id) }
    case 'reset':
      return {}
    default:
      return {}
  }
}
