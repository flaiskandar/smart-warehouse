import { loadState, saveState, addAudit, getAudits, seedAuditLog } from './db.js'
import { createSeedState, seedAudits } from './seed.js'
import { reducer, requirePerm, AppError } from './reducer.js'

export function createStore(db) {
  let state = loadState(db)
  if (!state) {
    state = createSeedState()
    saveState(db, state)
    seedAuditLog(db, seedAudits())
  }

  return {
    getState: () => state,

    apply(action, actor) {
      if (!action || !action.type) throw new AppError(400, 'Missing action type.')
      requirePerm(action.type, actor?.role)
      state = reducer(state, action, actor)
      saveState(db, state)
      addAudit(db, actor, action)
      return state
    },

    getAudits(limit) {
      return getAudits(db, limit)
    },

    exportState() {
      return {
        version: 1,
        exportedAt: new Date().toISOString(),
        state: JSON.parse(JSON.stringify(state)),
      }
    },

    restoreState(data) {
      if (!data || typeof data !== 'object' || !data.state || !Array.isArray(data.state.products)) {
        throw new AppError(400, 'Backup payload is invalid.')
      }
      state = JSON.parse(JSON.stringify(data.state))
      saveState(db, state)
      return state
    },
  }
}
