import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { summarizeAction } from './reducer.js'

export function createDb(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  }
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS kv (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      ts       TEXT NOT NULL,
      user_id  TEXT,
      username TEXT,
      action   TEXT NOT NULL,
      detail   TEXT
    );
  `)
  return db
}

export function loadState(db) {
  const row = db.prepare('SELECT value FROM kv WHERE key = ?').get('state')
  if (!row) return null
  try {
    return JSON.parse(row.value)
  } catch {
    return null
  }
}

export function saveState(db, state) {
  db.prepare('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)').run('state', JSON.stringify(state))
}

export function addAudit(db, actor, action) {
  db.prepare(
    'INSERT INTO audit_log (ts, user_id, username, action, detail) VALUES (?, ?, ?, ?, ?)',
  ).run(
    new Date().toISOString(),
    actor?.id || null,
    actor?.username || actor?.name || 'system',
    action?.type || 'unknown',
    JSON.stringify(summarizeAction(action)),
  )
}

export function seedAuditLog(db, audits) {
  const insert = db.prepare(
    'INSERT INTO audit_log (ts, user_id, username, action, detail) VALUES (?, ?, ?, ?, ?)',
  )
  for (const a of audits) {
    insert.run(a.ts, a.userId, a.username, a.action, a.detail)
  }
}

export function getAudits(db, limit = 200) {
  const rows = db
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?')
    .all(limit)
  return rows.map((r) => {
    let detail = {}
    try {
      detail = r.detail ? JSON.parse(r.detail) : {}
    } catch {
      detail = {}
    }
    return { id: r.id, ts: r.ts, userId: r.user_id, username: r.username, action: r.action, detail }
  })
}
