import express from 'express'
import cors from 'cors'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { createDb } from './db.js'
import { createStore } from './store.js'
import { createRouter } from './routes.js'
import { AppError } from './reducer.js'

let captureException = null
if (process.env.SENTRY_DSN) {
  try {
    const Sentry = await import('@sentry/node')
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      environment: process.env.NODE_ENV || 'development',
      tracesSampleRate: 0.1,
    })
    captureException = Sentry.captureException
  } catch (err) {
    console.warn('Sentry init skipped:', err.message)
  }
}

const db = createDb(process.env.DB_PATH || path.join(process.cwd(), 'data', 'warehouse.db'))
const store = createStore(db)

const app = express()
app.use(cors())
app.use(express.json({ limit: '10mb' }))
app.use('/api', createRouter(store))

const dist = path.join(process.cwd(), 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.use((err, req, res, _next) => {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message })
  }
  if (captureException) captureException(err)
  console.error(err)
  res.status(500).json({ error: 'Internal server error' })
})

const port = Number(process.env.PORT) || 5175
if (process.env.NODE_ENV !== 'test') {
  app.listen(port, () => {
    console.log(`Swissen API running on http://localhost:${port}`)
  })
}

export default app
