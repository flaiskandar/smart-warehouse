import bcrypt from 'bcryptjs'
import { seedUsers, seedZones, seedProducts, seedMovements } from '../src/data/seed.js'

export const seedSites = [
  { id: 'site-hq', code: 'HQ', name: 'Shah Alam HQ' },
  { id: 'site-pj', code: 'PJ', name: 'Petaling Jaya DC' },
]

const daysFromNow = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toISOString()
}

export const seedLots = [
  { id: 'lot-001', productId: 'p-sw001', lotNo: 'L-ALM-2401', expiry: daysFromNow(45), qty: 120, receivedAt: daysFromNow(-90) },
  { id: 'lot-002', productId: 'p-sw001', lotNo: 'L-ALM-2402', expiry: daysFromNow(140), qty: 120, receivedAt: daysFromNow(-30) },
  { id: 'lot-003', productId: 'p-sw003', lotNo: 'L-JUICE-2401', expiry: daysFromNow(12), qty: 20, receivedAt: daysFromNow(-60) },
  { id: 'lot-004', productId: 'p-sw004', lotNo: 'L-CHOC-2401', expiry: daysFromNow(90), qty: 150, receivedAt: daysFromNow(-45) },
  { id: 'lot-005', productId: 'p-sw008', lotNo: 'L-WATER-2401', expiry: daysFromNow(200), qty: 210, receivedAt: daysFromNow(-20) },
  { id: 'lot-006', productId: 'p-sw007', lotNo: 'L-YOG-2401', expiry: daysFromNow(60), qty: 120, receivedAt: daysFromNow(-10) },
  { id: 'lot-007', productId: 'p-sw002', lotNo: 'L-OAT-2401', expiry: daysFromNow(75), qty: 85, receivedAt: daysFromNow(-15) },
  { id: 'lot-008', productId: 'p-sw006', lotNo: 'L-OLIVE-2401', expiry: daysFromNow(400), qty: 64, receivedAt: daysFromNow(-80) },
  { id: 'lot-009', productId: 'p-sw005', lotNo: 'L-PASTA-2401', expiry: daysFromNow(30), qty: 18, receivedAt: daysFromNow(-5) },
]

export const seedOrders = [
  {
    id: 'o-001',
    type: 'so',
    ref: 'SO-0001',
    counterparty: 'Aeon Big Grocery',
    status: 'open',
    date: daysFromNow(-1),
    lines: [
      { productId: 'p-sw004', qty: 40, price: 3.1, received: 0, shipped: 0 },
      { productId: 'p-sw008', qty: 60, price: 6.5, received: 0, shipped: 0 },
    ],
  },
  {
    id: 'o-002',
    type: 'po',
    ref: 'PO-0001',
    counterparty: 'Green Farms Supply',
    status: 'open',
    date: daysFromNow(0),
    lines: [{ productId: 'p-sw005', qty: 100, price: 1.8, received: 0, shipped: 0 }],
  },
]

export const seedCounts = [
  {
    id: 'cc-0001',
    ref: 'CC-0001',
    zoneId: 'z-cold',
    status: 'applied',
    ts: daysFromNow(-1),
    by: 'Alex Morgan',
    items: [
      { productId: 'p-sw001', binId: 'bin-b1', expected: 120, counted: 118, diff: -2 },
    ],
  },
  {
    id: 'cc-0002',
    ref: 'CC-0002',
    zoneId: 'z-pick',
    status: 'applied',
    ts: daysFromNow(-2),
    by: 'Sam Carter',
    items: [
      { productId: 'p-sw004', binId: 'bin-c2', expected: 60, counted: 62, diff: 2 },
      { productId: 'p-sw005', binId: 'bin-a1', expected: 18, counted: 17, diff: -1 },
    ],
  },
  {
    id: 'cc-0003',
    ref: 'CC-0003',
    zoneId: 'z-cold',
    status: 'applied',
    ts: daysFromNow(-4),
    by: 'Alex Morgan',
    items: [
      { productId: 'p-sw003', binId: 'bin-b3', expected: 20, counted: 17, diff: -3 },
    ],
  },
]

export const seedTemps = [
  { id: 't-001', zoneId: 'z-cold', temp: 3.6, ts: daysFromNow(0), by: 'Sam Carter' },
  { id: 't-002', zoneId: 'z-cold', temp: 3.2, ts: daysFromNow(0), by: 'Sam Carter' },
]

const auditTs = (daysAgoN, hour, minute) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgoN)
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

export const seedAudits = () => [
  { ts: auditTs(14, 8, 12), userId: 'u-operator', username: 'operator', action: 'recordMovement', detail: { kind: 'inbound', productId: 'p-sw001', qty: '120', binId: 'bin-b1' } },
  { ts: auditTs(13, 9, 40), userId: 'u-admin', username: 'admin', action: 'addProduct', detail: { sku: 'SW-009', name: 'Cold Pressed Juice' } },
  { ts: auditTs(12, 10, 5), userId: 'u-operator', username: 'operator', action: 'recordMovement', detail: { kind: 'inbound', productId: 'p-sw008', qty: '180', binId: 'bin-d1' } },
  { ts: auditTs(11, 11, 30), userId: 'u-admin', username: 'admin', action: 'addZone', detail: { name: 'Picking Zone' } },
  { ts: auditTs(10, 14, 15), userId: 'u-operator', username: 'operator', action: 'logTemp', detail: { zoneId: 'z-cold', temp: '3.4' } },
  { ts: auditTs(9, 9, 50), userId: 'u-operator', username: 'operator', action: 'recordMovement', detail: { kind: 'outbound', productId: 'p-sw004', qty: '30', binId: 'bin-c2' } },
  { ts: auditTs(8, 13, 20), userId: 'u-admin', username: 'admin', action: 'saveCount', detail: { zoneId: 'z-cold', items: '1', apply: true } },
  { ts: auditTs(7, 10, 45), userId: 'u-admin', username: 'admin', action: 'addOrder', detail: { type: 'so', counterparty: 'Aeon Big Grocery', lines: 2 } },
  { ts: auditTs(6, 15, 10), userId: 'u-operator', username: 'operator', action: 'receiveOrderLine', detail: { orderId: 'o-002', line: '0', qty: '100' } },
  { ts: auditTs(5, 9, 35), userId: 'u-operator', username: 'operator', action: 'recordMovement', detail: { kind: 'outbound', productId: 'p-sw003', qty: '12', binId: 'bin-c1' } },
  { ts: auditTs(4, 12, 25), userId: 'u-admin', username: 'admin', action: 'saveCount', detail: { zoneId: 'z-cold', items: '1', apply: true } },
  { ts: auditTs(4, 16, 40), userId: 'u-operator', username: 'operator', action: 'logTemp', detail: { zoneId: 'z-cold', temp: '3.1' } },
  { ts: auditTs(3, 8, 55), userId: 'u-operator', username: 'operator', action: 'fulfillOrder', detail: { orderId: 'o-001', picks: 2 } },
  { ts: auditTs(3, 11, 5), userId: 'u-admin', username: 'admin', action: 'addOrder', detail: { type: 'po', counterparty: 'Green Farms Supply', lines: 1 } },
  { ts: auditTs(2, 10, 30), userId: 'u-operator', username: 'operator', action: 'saveCount', detail: { zoneId: 'z-pick', items: '2', apply: true } },
  { ts: auditTs(1, 9, 15), userId: 'u-admin', username: 'admin', action: 'recordMovement', detail: { kind: 'inbound', productId: 'p-sw006', qty: '44', binId: 'bin-a3' } },
  { ts: auditTs(1, 14, 50), userId: 'u-admin', username: 'admin', action: 'updateProduct', detail: { id: 'p-sw005' } },
  { ts: auditTs(0, 8, 20), userId: 'u-operator', username: 'operator', action: 'logTemp', detail: { zoneId: 'z-cold', temp: '3.6' } },
].map((a) => ({ ...a, detail: JSON.stringify(a.detail) }))

export function createSeedState() {
  const zones = JSON.parse(JSON.stringify(seedZones)).map((z) => ({
    ...z,
    siteId: z.siteId || 'site-hq',
  }))
  return {
    sites: JSON.parse(JSON.stringify(seedSites)),
    zones,
    products: JSON.parse(JSON.stringify(seedProducts)),
    movements: seedMovements(),
    lots: JSON.parse(JSON.stringify(seedLots)),
    orders: JSON.parse(JSON.stringify(seedOrders)),
    counts: JSON.parse(JSON.stringify(seedCounts)),
    temps: JSON.parse(JSON.stringify(seedTemps)),
    users: seedUsers.map((u) => ({
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      active: u.active,
      password_hash: bcrypt.hashSync(u.password, 10),
    })),
  }
}
