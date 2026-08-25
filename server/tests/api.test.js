import { test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'

process.env.NODE_ENV = 'test'
process.env.DB_PATH = ':memory:'
const { default: app } = await import('../index.js')

test('login returns a token for valid credentials', async () => {
  const res = await request(app).post('/api/login').send({ username: 'admin', password: 'admin123' })
  assert.equal(res.status, 200)
  assert.ok(res.body.token)
  assert.equal(res.body.user.username, 'admin')
  assert.equal(res.body.user.password, undefined)
})

test('login rejects bad credentials', async () => {
  const res = await request(app).post('/api/login').send({ username: 'admin', password: 'nope' })
  assert.equal(res.status, 401)
})

test('state endpoint requires auth', async () => {
  const res = await request(app).get('/api/state')
  assert.equal(res.status, 401)
})

test('state endpoint works with token', async () => {
  const login = await request(app).post('/api/login').send({ username: 'operator', password: 'op123' })
  const res = await request(app)
    .get('/api/state')
    .set('Authorization', `Bearer ${login.body.token}`)
  assert.equal(res.status, 200)
  assert.ok(Array.isArray(res.body.state.products))
})

test('operator can record a movement through the API', async () => {
  const login = await request(app).post('/api/login').send({ username: 'operator', password: 'op123' })
  const res = await request(app)
    .post('/api/action')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ action: { type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 7, binId: 'bin-b1' } })
  assert.equal(res.status, 200)
  assert.equal(res.body.state.products.find((p) => p.id === 'p-sw001').stock, 247)
})

test('viewer is denied through the API', async () => {
  const login = await request(app).post('/api/login').send({ username: 'auditor', password: 'audit123' })
  const res = await request(app)
    .post('/api/action')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ action: { type: 'recordMovement', kind: 'inbound', productId: 'p-sw001', qty: 1, binId: 'bin-b1' } })
  assert.equal(res.status, 403)
})

test('export is admin-only', async () => {
  const op = await request(app).post('/api/login').send({ username: 'operator', password: 'op123' })
  const denied = await request(app)
    .get('/api/export')
    .set('Authorization', `Bearer ${op.body.token}`)
  assert.equal(denied.status, 403)

  const admin = await request(app).post('/api/login').send({ username: 'admin', password: 'admin123' })
  const ok = await request(app)
    .get('/api/export')
    .set('Authorization', `Bearer ${admin.body.token}`)
  assert.equal(ok.status, 200)
  assert.ok(Array.isArray(ok.body.state.products))
})

test('audit endpoint returns entries', async () => {
  const login = await request(app).post('/api/login').send({ username: 'admin', password: 'admin123' })
  const res = await request(app)
    .get('/api/audit')
    .set('Authorization', `Bearer ${login.body.token}`)
  assert.equal(res.status, 200)
  assert.ok(Array.isArray(res.body.audits))
  assert.ok(res.body.audits.some((a) => a.action === 'recordMovement'))
})

test('fresh database is seeded with audit history', async () => {
  const login = await request(app).post('/api/login').send({ username: 'admin', password: 'admin123' })
  const res = await request(app)
    .get('/api/audit?limit=100')
    .set('Authorization', `Bearer ${login.body.token}`)
  assert.ok(res.body.audits.length >= 10, `expected seeded audit entries, got ${res.body.audits.length}`)
  const actions = new Set(res.body.audits.map((a) => a.action))
  for (const expected of ['recordMovement', 'saveCount', 'logTemp', 'addProduct', 'addOrder', 'fulfillOrder']) {
    assert.ok(actions.has(expected), `expected ${expected} in seeded audit log`)
  }
  assert.ok(res.body.audits.every((a) => a.username && a.detail))
})
