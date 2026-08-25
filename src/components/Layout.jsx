import { useAuth } from '../data/auth.jsx'
import { useWarehouse } from '../data/store.jsx'

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z' },
  { id: 'scan', label: 'Barcode Scan', icon: 'M3 7v10h2V7H3zm4 0v10h2V7H7zm4 0v10h2V7h-2zm4 0v10h2V7h-2zm4 0v10h2V7h-2z' },
  { id: 'inventory', label: 'Inventory', icon: 'M4 7l8-4 8 4-8 4-8-4zm-2 5l10 5 10-5M6 12v5c0 1 3 3 6 3s6-2 6-3v-5' },
  { id: 'movements', label: 'Inbound / Outbound', icon: 'M16 3l5 5-5 5V9H4V7h12V3zM8 21l-5-5 5-5v4h12v2H8v4z' },
  { id: 'orders', label: 'Orders (PO / SO)', icon: 'M6 2h9l5 5v15H6V2zm2 2v16h10V8h-4V4H8zm3 6v2h4v2h-4v2h4v2h-4v2h2v-2h-2v2h4v-4h-4v-2h4v-2h-4z' },
  { id: 'zones', label: 'Zones & Bins', icon: 'M4 3h7v7H4V3zm9 0h7v7h-7V3zM4 14h7v7H4v-7zm9 0h7v7h-7v-7z' },
  { id: 'counting', label: 'Cycle Counts', icon: 'M11 4a1 1 0 100 2h.6l-1.2 7H8a1 1 0 100 2h2.9l-.6 3.6a1 1 0 01-1.9.3 1 1 0 00-1.4.6l-.3.8a1 1 0 001.9.6l.6-3.4H12a1 1 0 001-1.2l1.3-7.4H16a1 1 0 100-2h-2.5l1.3-1.3a1 1 0 10-1.4-1.4L11.6 4H11z' },
  { id: 'activity', label: 'Audit Log', icon: 'M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h10v2H4v-2zM20 14l2 2-2 2-2-2 2-2zm-4 4h6v2h-6v-2z' },
  { id: 'reports', label: 'Reports & Backup', icon: 'M3 3h18v18H3V3zm2 2v14h14V5H5zm3 3h8v2H8V8zm0 4h8v2H8v-2zm0 4h5v2H8v-2z' },
  { id: 'users', label: 'Users', icon: 'M12 12a4 4 0 100-8 4 4 0 000 8zm-8 7a8 8 0 0116 0H4z', perm: 'users.manage' },
]

export default function Layout({ page, setPage, children, alerts }) {
  const { currentUser, can, logout, roleLabel } = useAuth()
  const { clear } = useWarehouse()

  const visible = navItems.filter((item) => !item.perm || can(item.perm))

  const signOut = () => {
    logout()
    clear()
  }

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="brand-name">Swissen</div>
            <div className="brand-sub">Smart Warehouse</div>
          </div>
        </div>
        <nav className="nav">
          {visible.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? 'active' : ''}`}
              onClick={() => setPage(item.id)}
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d={item.icon} fill="currentColor" />
              </svg>
              <span>{item.label}</span>
              {item.id === 'dashboard' && alerts > 0 && (
                <span className="nav-badge">{alerts}</span>
              )}
            </button>
          ))}
        </nav>
        {currentUser && (
          <div className="sidebar-user">
            <div className="avatar">{currentUser.name.slice(0, 1).toUpperCase()}</div>
            <div className="sidebar-user-meta">
              <div className="sidebar-user-name">{currentUser.name}</div>
              <div className={`role-badge role-${currentUser.role}`}>{roleLabel}</div>
            </div>
            <button className="icon-btn" title="Sign out" onClick={signOut}>⏻</button>
          </div>
        )}
        <div className="sidebar-foot">
          <div className="live-dot" />
          <span>API connected</span>
        </div>
      </aside>
      <main className="content">{children}</main>
    </div>
  )
}
