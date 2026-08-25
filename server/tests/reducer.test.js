import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDb } from '../db.js'
import { createStore } from '../store.js'
import { PermissionError } from '../reducer.js'
import { comparePassword } from '../auth.js'

function freshStore() {
  return createStore(createDb(':memory:'))
}

const admin = { id: 'u-admin', username: 'admin', name: 'Alex Morgan', role: 'admin' }
const operator = { id: 'u-operator', username: 'operator', name: 'Sam Carter', role: 'operator' }
const viewer = { id: 'u-auditor', username: 'auditor', name: 'Riley Kim', role: 'viewer' }

test('seed users are stored with hashed passwords', () => {
  const store = freshStore()
  const users = store.getState().users
  assert.equal(users.length, 3)
  const adminUser = users.find((u) => u.username === 'admin')
  assert.ok(adminUser.password_hash && !adminUser.password)
  assert.equal(comparePassword('admin123', adminUser.password_hash), true)
  assert.equal(comparePassword('wrong', adminUser.password_hash), false)
})

test('seed state contains the new Phase 2 collections', () => {
  const state = freshStore().getState()
  for (const key of ['sites', 'zones', 'products', 'movements', 'lots', 'orders', 'counts', 'temps', 'users']) {
    assert.ok(Array.isArray(state[key]), `${key} should be an array`)
  }
  assert.ok(state.lots.length >= 3)
  assert.ok(state.orders.length >= 2)
})

test('inbound movement adds stock and creates a lot', () => {
  const store = freshStore()
  const state = store.apply(
    { type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 40, binId: 'bin-b1', lotNo: 'L-NEW-1', expiry: '2030-01-01' },
    admin,
  )
  const product = state.products.find((p) => p.id === 'p-sw001')
  assert.equal(product.stock, 280)
  const lot = state.lots.find((l) => l.lotNo === 'L-NEW-1')
  assert.ok(lot)
  assert.equal(lot.qty, 40)
  assert.equal(state.movements[0].ref.startsWith('SW-IN-'), true)
})

test('outbound movement decrements lot when lotId given', () => {
  const store = freshStore()
  const before = store.getState().lots.find((l) => l.id === 'lot-001')
  const state = store.apply(
    { type: 'recordMovement', kind: 'outbound', productId: 'p-sw001', qty: 30, binId: 'bin-b1', lotId: 'lot-001' },
    operator,
  )
  const after = state.lots.find((l) => l.id === 'lot-001')
  assert.equal(after.qty, before.qty - 30)
  assert.equal(state.products.find((p) => p.id === 'p-sw001').stock, 210)
})

test('outbound splits across multiple bins', () => {
  const store = freshStore()
  const state = store.apply(
    { type: 'recordMovement', kind: 'outbound', productId: 'p-sw008', qty: 200, binId: 'bin-d1' },
    operator,
  )
  const product = state.products.find((p) => p.id === 'p-sw008')
  assert.equal(product.stock, 10)
  assert.equal(product.bins.some((b) => b.binId === 'bin-d1'), false)
  assert.equal(product.bins.find((b) => b.binId === 'bin-d2').qty, 10)
  const outbound = state.movements.slice(0, 2)
  assert.equal(outbound.every((m) => m.type === 'outbound' && m.productId === 'p-sw008'), true)
  assert.equal(outbound[0].ref, outbound[1].ref)
})

test('outbound over stock is rejected', () => {
  const store = freshStore()
  assert.throws(
    () => store.apply({ type: 'recordMovement', kind: 'outbound', productId: 'p-sw005', qty: 999 }, operator),
    /on hand/,
  )
})

test('inbound over bin capacity is rejected', () => {
  const store = freshStore()
  assert.throws(
    () => store.apply({ type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 1000, binId: 'bin-a1' }, operator),
    /free slots/,
  )
})

test('viewer role is blocked from recording movements', () => {
  const store = freshStore()
  assert.throws(
    () => store.apply({ type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 5, binId: 'bin-b1' }, viewer),
    (err) => err instanceof PermissionError,
  )
})

test('operator cannot manage inventory', () => {
  const store = freshStore()
  assert.throws(
    () => store.apply({ type: 'addProduct', product: { sku: 'X-1', name: 'Test' } }, operator),
    (err) => err instanceof PermissionError,
  )
})

test('addProduct with opening stock stores it in a bin and logs an inbound movement', () => {
  const store = freshStore()
  const state = store.apply(
    {
      type: 'addProduct',
      product: {
        sku: 'SW-900',
        name: 'Test Widget',
        initialQty: 25,
        binId: 'bin-a2',
        lotNo: 'L-OPEN-1',
        expiry: '2030-06-30',
      },
    },
    admin,
  )
  const product = state.products.find((p) => p.sku === 'SW-900')
  assert.ok(product)
  assert.equal(product.stock, 25)
  assert.deepEqual(product.bins, [{ binId: 'bin-a2', qty: 25 }])
  const mv = state.movements.find((m) => m.productId === product.id)
  assert.ok(mv, 'opening stock should create a movement')
  assert.equal(mv.type, 'inbound')
  assert.equal(mv.qty, 25)
  const lot = state.lots.find((l) => l.productId === product.id)
  assert.equal(lot.lotNo, 'L-OPEN-1')
  assert.equal(lot.qty, 25)
})

test('addProduct with opening stock but no bin is rejected', () => {
  const store = freshStore()
  assert.throws(
    () =>
      store.apply(
        { type: 'addProduct', product: { sku: 'SW-901', name: 'No Bin', initialQty: 5 } },
        admin,
      ),
    /bin/,
  )
})

test('addProduct with opening stock over bin capacity is rejected', () => {
  const store = freshStore()
  assert.throws(
    () =>
      store.apply(
        { type: 'addProduct', product: { sku: 'SW-902', name: 'Over Cap', initialQty: 9999, binId: 'bin-c1' } },
        admin,
      ),
    /free slots/,
  )
})

test('addProduct without opening stock starts at zero', () => {
  const store = freshStore()
  const state = store.apply(
    { type: 'addProduct', product: { sku: 'SW-903', name: 'Empty Start' } },
    admin,
  )
  const product = state.products.find((p) => p.sku === 'SW-903')
  assert.equal(product.stock, 0)
  assert.deepEqual(product.bins, [])
})

test('cannot ship from an expired lot', () => {
  const store = freshStore()
  const state = store.apply(
    { type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 10, binId: 'bin-b1', lotNo: 'L-EXPIRED', expiry: '2020-01-01' },
    operator,
  )
  const lot = state.lots.find((l) => l.lotNo === 'L-EXPIRED')
  assert.throws(
    () => store.apply({ type: 'recordMovement', kind: 'outbound', productId: 'p-sw001', qty: 5, binId: 'bin-b1', lotId: lot.id }, operator),
    /expired/,
  )
})

test('fulfillOrder rejects a wrong item pick', () => {
  const store = freshStore()
  assert.throws(
    () =>
      store.apply(
        {
          type: 'fulfillOrder',
          orderId: 'o-001',
          picks: [{ lineIdx: 0, productId: 'p-sw008', qty: 5 }],
        },
        operator,
      ),
    /Wrong item picked/,
  )
})

test('fulfillOrder ships valid picks and closes the order', () => {
  const store = freshStore()
  const state = store.apply(
    {
      type: 'fulfillOrder',
      orderId: 'o-001',
      picks: [
        { lineIdx: 0, productId: 'p-sw004', qty: 40 },
        { lineIdx: 1, productId: 'p-sw008', qty: 60 },
      ],
    },
    operator,
  )
  const order = state.orders.find((o) => o.id === 'o-001')
  assert.equal(order.status, 'closed')
  assert.equal(state.movements.filter((m) => m.orderId === 'o-001').length >= 2, true)
})

test('saveCount computes discrepancies and can apply adjustments', () => {
  const store = freshStore()
  const applied = store.apply(
    {
      type: 'saveCount',
      zoneId: 'z-cold',
      apply: true,
      items: [{ productId: 'p-sw001', binId: 'bin-b1', counted: 118 }],
    },
    operator,
  )
  const session = applied.counts[0]
  assert.equal(session.status, 'applied')
  assert.equal(session.items[0].expected, 120)
  assert.equal(session.items[0].diff, -2)
  assert.equal(applied.products.find((p) => p.id === 'p-sw001').stock, 238)
  assert.ok(applied.movements.some((m) => m.type === 'adjustment'))
})

test('seed movements include adjustment entries with ADJ refs', () => {
  const state = freshStore().getState()
  const adjustments = state.movements.filter((m) => m.type === 'adjustment')
  assert.ok(adjustments.length >= 3, 'seed should contain adjustment movements')
  assert.ok(adjustments.every((m) => m.ref.startsWith('SW-ADJ-')))
  assert.ok(adjustments.every((m) => m.note.startsWith('Cycle count adjustment')))
  assert.ok(adjustments.every((m) => m.by))
})

test('new adjustment movements get SW-ADJ refs', () => {
  const store = freshStore()
  const state = store.apply(
    {
      type: 'saveCount',
      zoneId: 'z-ambient',
      apply: true,
      items: [{ productId: 'p-sw002', binId: 'bin-a1', counted: 83 }],
    },
    operator,
  )
  const mv = state.movements.find((m) => m.type === 'adjustment' && m.note.includes('CC-'))
  assert.ok(mv.ref.startsWith('SW-ADJ-'))
})

test('user cannot deactivate themselves', () => {
  const store = freshStore()
  assert.throws(
    () => store.apply({ type: 'updateUser', user: { id: 'u-admin', active: false } }, admin),
    /own account/,
  )
})

test('reset reseeds the demo data', () => {
  const store = freshStore()
  store.apply({ type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 50, binId: 'bin-b1' }, admin)
  const state = store.apply({ type: 'reset' }, admin)
  assert.equal(state.products.find((p) => p.id === 'p-sw001').stock, 240)
})

test('audit log records actions', () => {
  const store = freshStore()
  store.apply({ type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 10, binId: 'bin-b1' }, operator)
  const audits = store.getAudits()
  assert.ok(audits.length >= 1)
  assert.equal(audits[0].action, 'recordMovement')
  assert.equal(audits[0].username, 'operator')
})

test('unknown action type throws', () => {
  const store = freshStore()
  assert.throws(() => store.apply({ type: 'nonsense' }, admin), /Unknown action type/)
})
