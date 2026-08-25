import { Router } from 'express'
import { comparePassword, signToken, verifyToken, publicUser } from './auth.js'
import { AppError, PermissionError } from './reducer.js'

export function createRouter(store) {
  const router = Router()

  router.post('/login', (req, res, next) => {
    try {
      const { username, password } = req.body || {}
      const state = store.getState()
      const user = state.users.find(
        (u) => u.username.toLowerCase() === String(username || '').trim().toLowerCase() && u.active,
      )
      if (!user || !comparePassword(String(password || ''), user.password_hash)) {
        throw new AppError(401, 'Invalid username or password.')
      }
      res.json({ token: signToken(user), user: publicUser(user) })
    } catch (err) {
      next(err)
    }
  })

  router.get('/health', (req, res) => {
    res.json({ ok: true })
  })

  router.use((req, res, next) => {
    try {
      const header = req.headers.authorization || ''
      const token = header.startsWith('Bearer ') ? header.slice(7) : null
      if (!token) throw new AppError(401, 'Authentication required.')
      let payload
      try {
        payload = verifyToken(token)
      } catch (err) {
        if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
          throw new AppError(401, 'Session expired. Please sign in again.')
        }
        throw err
      }
      const user = store.getState().users.find((u) => u.id === payload.sub && u.active)
      if (!user) throw new AppError(401, 'Account is no longer active.')
      req.user = { id: user.id, username: user.username, name: user.name, role: user.role }
      next()
    } catch (err) {
      next(err)
    }
  })

  router.get('/state', (req, res) => {
    res.json({ state: store.getState() })
  })

  router.post('/action', (req, res, next) => {
    try {
      const state = store.apply(req.body?.action, req.user)
      res.json({ ok: true, state })
    } catch (err) {
      next(err)
    }
  })

  router.get('/audit', (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 200, 1000)
    res.json({ audits: store.getAudits(limit) })
  })

  router.get('/export', (req, res, next) => {
    try {
      if (req.user.role !== 'admin') throw new PermissionError('Only a Manager can export backups.')
      res.json(store.exportState())
    } catch (err) {
      next(err)
    }
  })

  router.post('/restore', (req, res, next) => {
    try {
      if (req.user.role !== 'admin') throw new PermissionError('Only a Manager can restore backups.')
      const state = store.restoreState(req.body?.data)
      res.json({ ok: true, state })
    } catch (err) {
      next(err)
    }
  })

  return router
}
