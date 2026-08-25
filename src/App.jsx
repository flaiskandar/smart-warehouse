import { useEffect, useMemo, useState } from 'react'
import { WarehouseProvider, useWarehouse } from './data/store.jsx'
import { AuthProvider, useAuth } from './data/auth.jsx'
import Layout from './components/Layout.jsx'
import Login from './components/Login.jsx'
import Dashboard from './components/Dashboard.jsx'
import Scan from './components/Scan.jsx'
import Inventory from './components/Inventory.jsx'
import Movements from './components/Movements.jsx'
import Zones from './components/Zones.jsx'
import Users from './components/Users.jsx'
import Orders from './components/Orders.jsx'
import Counting from './components/Counting.jsx'
import Activity from './components/Activity.jsx'
import Reports from './components/Reports.jsx'

function LoadingScreen() {
  return (
    <div className="boot">
      <div className="boot-spinner" />
      <div className="boot-title">Loading warehouse data…</div>
      <div className="boot-sub">Syncing from the Swissen API</div>
    </div>
  )
}

function OfflineScreen({ message, onRetry }) {
  return (
    <div className="boot">
      <div className="boot-icon">⚠</div>
      <div className="boot-title">Cannot reach the Swissen API</div>
      <div className="boot-sub">{message || 'Is the backend running? Start it with `npm run dev:server`.'}</div>
      <button className="btn btn-primary" onClick={onRetry}>Retry connection</button>
    </div>
  )
}

function Shell() {
  const { currentUser, logout } = useAuth()
  const { state, loading, error, load, authExpired } = useWarehouse()
  const [page, setPage] = useState('dashboard')

  useEffect(() => {
    if (currentUser) load()
  }, [currentUser, load])

  useEffect(() => {
    if (authExpired) logout()
  }, [authExpired, logout])

  const allowed = useMemo(() => {
    const set = new Set(['dashboard', 'inventory', 'movements', 'zones', 'orders', 'counting', 'activity', 'reports'])
    if (currentUser?.role === 'admin' || currentUser?.role === 'operator') set.add('scan')
    return set
  }, [currentUser])

  const safePage = allowed.has(page) ? page : 'dashboard'

  const alerts = useMemo(() => {
    if (!state) return 0
    const lowStock = state.products.filter((p) => p.stock <= p.reorderLevel).length
    const cutoff = Date.now() + 30 * 86400000
    const expiring = state.lots.filter(
      (l) => l.qty > 0 && l.expiry && new Date(l.expiry).getTime() < cutoff,
    ).length
    return lowStock + expiring
  }, [state])

  if (!currentUser) return <Login />
  if (loading) return <LoadingScreen />
  if (!state) return <OfflineScreen message={error} onRetry={load} />

  return (
    <Layout page={safePage} setPage={setPage} alerts={alerts}>
      {safePage === 'dashboard' && <Dashboard go={setPage} />}
      {safePage === 'scan' && <Scan />}
      {safePage === 'inventory' && <Inventory />}
      {safePage === 'movements' && <Movements />}
      {safePage === 'zones' && <Zones />}
      {safePage === 'users' && <Users />}
      {safePage === 'orders' && <Orders />}
      {safePage === 'counting' && <Counting />}
      {safePage === 'activity' && <Activity />}
      {safePage === 'reports' && <Reports />}
    </Layout>
  )
}

export default function App() {
  return (
    <WarehouseProvider>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </WarehouseProvider>
  )
}
