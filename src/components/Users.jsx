import { useState } from 'react'
import { useWarehouse } from '../data/store.jsx'
import { useAuth, ROLE_LABELS } from '../data/auth.jsx'
import { Modal, Field, Badge, inputClass } from './ui.jsx'

const emptyForm = { username: '', password: '', name: '', role: 'operator' }

export default function Users() {
  const { state, dispatch } = useWarehouse()
  const { currentUser } = useAuth()
  const { users } = state

  const [modalOpen, setModalOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(null)

  const openAdd = () => {
    setForm(emptyForm)
    setError('')
    setModalOpen(true)
  }

  const submit = (e) => {
    e.preventDefault()
    const username = form.username.trim()
    const name = form.name.trim()
    if (!username || !name) return setError('Username and name are required.')
    if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      return setError(`Username "${username}" is already taken.`)
    }
    dispatch({ type: 'addUser', user: { username, name, password: form.password.trim(), role: form.role } })
    setModalOpen(false)
  }

  const setRole = (user, role) => {
    dispatch({ type: 'updateUser', user: { id: user.id, role } })
  }

  const toggleActive = (user) => {
    if (user.id === currentUser.id) return
    dispatch({ type: 'updateUser', user: { id: user.id, active: !user.active } })
  }

  const remove = (user) => {
    dispatch({ type: 'deleteUser', id: user.id })
    setConfirmDelete(null)
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Users</h1>
          <p className="sub">
            Who can access the warehouse, and what each account is allowed to do.
          </p>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={openAdd}>Add user</button>
        </div>
      </header>

      <div className="card table-card">
        <table className="table">
          <thead>
            <tr>
              <th>User</th>
              <th>Username</th>
              <th>Role</th>
              <th>Permissions</th>
              <th>Status</th>
              <th className="num">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const isSelf = u.id === currentUser.id
              return (
                <tr key={u.id}>
                  <td>
                    <div className="cell-title">
                      {u.name}
                      {isSelf && <span className="chip chip-self">you</span>}
                    </div>
                    <div className="cell-sub mono">{u.id}</div>
                  </td>
                  <td className="mono">{u.username}</td>
                  <td>
                    <select
                      className="input role-select"
                      value={u.role}
                      onChange={(e) => setRole(u, e.target.value)}
                    >
                      {Object.entries(ROLE_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="perm-tags">
                      {u.role === 'admin' && <><Badge variant="purple">Full access</Badge></>}
                      {u.role === 'operator' && <><Badge variant="green">Inbound / Outbound</Badge></>}
                      {u.role === 'viewer' && <><Badge variant="slate">Read-only</Badge></>}
                    </div>
                  </td>
                  <td>
                    <button
                      className={`status-pill ${u.active ? 'status-on' : 'status-off'}`}
                      onClick={() => toggleActive(u)}
                      disabled={isSelf}
                      title={isSelf ? "You can't deactivate yourself" : 'Click to toggle'}
                    >
                      {u.active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="num actions">
                    {!isSelf && (
                      <button className="icon-btn danger" title="Remove user" onClick={() => setConfirmDelete(u)}>✕</button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="card role-matrix">
        <h3>What each role can do</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Capability</th>
              <th>Manager</th>
              <th>Operator</th>
              <th>Auditor</th>
            </tr>
          </thead>
          <tbody>
            {[
              ['View dashboard & reports', '✓', '✓', '✓'],
              ['View inventory / zones / ledger', '✓', '✓', '✓'],
              ['Record inbound & outbound', '✓', '✓', '—'],
              ['Barcode scanning operations', '✓', '✓', '—'],
              ['Reverse / undo movements', '✓', '—', '—'],
              ['Manage products', '✓', '—', '—'],
              ['Manage zones & bins', '✓', '—', '—'],
              ['Manage user accounts', '✓', '—', '—'],
            ].map(([cap, m, o, v]) => (
              <tr key={cap}>
                <td>{cap}</td>
                <td className={m === '✓' ? 't-green' : 'muted'}>{m}</td>
                <td className={o === '✓' ? 't-green' : 'muted'}>{o}</td>
                <td className={v === '✓' ? 't-green' : 'muted'}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <Modal
          title="Add user"
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setModalOpen(false)}>Cancel</button>
              <button className="btn btn-primary" form="user-form" type="submit">Add user</button>
            </>
          }
        >
          <form id="user-form" className="form" onSubmit={submit}>
            {error && <div className="form-error">{error}</div>}
            <Field label="Full name">
              <input className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Jordan Lee" />
            </Field>
            <div className="form-row">
              <Field label="Username">
                <input className={inputClass} value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="jlee" />
              </Field>
              <Field label="Password" hint="Hashed and stored server-side.">
                <input className={inputClass} type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Set a password" />
              </Field>
            </div>
            <Field label="Role">
              <select className={inputClass} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="manager" disabled>— choose a role —</option>
                <option value="admin">Manager — full access</option>
                <option value="operator">Operator — inbound / outbound</option>
                <option value="viewer">Auditor — read-only</option>
              </select>
            </Field>
          </form>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Remove user"
          onClose={() => setConfirmDelete(null)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button className="btn btn-danger" onClick={() => remove(confirmDelete)}>Remove</button>
            </>
          }
        >
          <p>
            Remove <strong>{confirmDelete.name}</strong> ({confirmDelete.username})? They will lose
            access immediately.
          </p>
        </Modal>
      )}
    </div>
  )
}
