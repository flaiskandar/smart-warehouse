import { useEffect } from 'react'

export function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="modal-overlay" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

const badgeColors = {
  inbound: 'green',
  outbound: 'blue',
  adjustment: 'amber',
  cold: 'cyan',
  storage: 'purple',
  pick: 'amber',
  bulk: 'slate',
  low: 'red',
  ok: 'green',
}

export function Badge({ variant, children }) {
  const cls = badgeColors[variant] || 'slate'
  return <span className={`badge badge-${cls}`}>{children}</span>
}

export function StatCard({ icon, label, value, sub, tone }) {
  return (
    <div className="card stat">
      <div className={`stat-icon stat-icon-${tone || 'default'}`}>{icon}</div>
      <div className="stat-meta">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  )
}

export function EmptyState({ icon, title, message }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <div className="empty-title">{title}</div>
      <div className="empty-msg">{message}</div>
    </div>
  )
}

export function PermissionNotice({ title, children }) {
  return (
    <div className="perm-notice">
      <svg viewBox="0 0 24 24" width="20" height="20" className="perm-icon" aria-hidden="true">
        <path d="M12 1a5 5 0 00-5 5v3H6a2 2 0 00-2 2v9a2 2 0 002 2h12a2 2 0 002-2v-9a2 2 0 00-2-2h-1V6a5 5 0 00-5-5zm-3 8V6a3 3 0 016 0v3H9zm3 4a2 2 0 00-1 3.7V19h2v-2.3a2 2 0 00-1-3.7z" fill="currentColor" />
      </svg>
      <div>
        <div className="perm-title">{title || 'Read-only access'}</div>
        <div className="perm-msg">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export const inputClass = 'input'

export const currency = (n) =>
  `RM ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const fmtDateTime = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
