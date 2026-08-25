import { useMemo } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { useWarehouse } from '../data/store.jsx'
import { useAuth } from '../data/auth.jsx'
import { StatCard, Badge, currency } from './ui.jsx'

const CAT_COLORS = ['#10b981', '#38bdf8', '#a78bfa', '#fbbf24', '#fb7185', '#34d399', '#f472b6', '#60a5fa']

function trendData(movements, days = 14) {
  const labels = []
  const now = new Date()
  const map = {}
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    d.setDate(now.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    labels.push(key)
    map[key] = { date: key, inbound: 0, outbound: 0 }
  }
  for (const mv of movements) {
    const key = new Date(mv.date).toISOString().slice(0, 10)
    if (map[key]) map[key][mv.type] += mv.qty
  }
  return labels.map((k) => ({
    ...map[k],
    label: new Date(k + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  }))
}

export default function Dashboard({ go }) {
  const { state } = useWarehouse()
  const { can } = useAuth()
  const { products, movements, zones, lots, orders, temps } = state

  const lowStock = useMemo(
    () => products.filter((p) => p.stock <= p.reorderLevel),
    [products],
  )

  const expiringLots = useMemo(() => {
    const cutoff = Date.now() + 30 * 86400000
    return lots
      .filter((l) => l.qty > 0 && l.expiry && new Date(l.expiry).getTime() < cutoff)
      .sort((a, b) => a.expiry.localeCompare(b.expiry))
  }, [lots])

  const openOrders = useMemo(() => orders.filter((o) => o.status === 'open'), [orders])

  const coldZones = useMemo(
    () =>
      zones
        .filter((z) => z.type === 'cold')
        .map((z) => ({ ...z, lastTemp: temps.find((t) => t.zoneId === z.id)?.temp })),
    [zones, temps],
  )

  const today = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const todays = movements.filter((mv) => new Date(mv.date) >= start)
    return {
      in: todays.filter((m) => m.type === 'inbound').reduce((s, m) => s + m.qty, 0),
      out: todays.filter((m) => m.type === 'outbound').reduce((s, m) => s + m.qty, 0),
    }
  }, [movements])

  const totalUnits = products.reduce((s, p) => s + p.stock, 0)
  const totalValue = products.reduce((s, p) => s + p.stock * p.price, 0)
  const utilization = useMemo(() => {
    let used = 0
    let cap = 0
    for (const z of zones) {
      for (const b of z.bins) {
        cap += b.capacity
      }
    }
    for (const p of products) {
      for (const a of p.bins) used += a.qty
    }
    return cap ? Math.round((used / cap) * 100) : 0
  }, [products, zones])

  const categoryData = useMemo(() => {
    const map = {}
    for (const p of products) {
      map[p.category] = (map[p.category] || 0) + p.stock
    }
    return Object.entries(map).map(([name, value]) => ({ name, value }))
  }, [products])

  const topValue = useMemo(
    () =>
      [...products]
        .sort((a, b) => b.stock * b.price - a.stock * a.price)
        .slice(0, 6)
        .map((p) => ({ name: p.sku, value: Math.round(p.stock * p.price) })),
    [products],
  )

  const chart = useMemo(() => trendData(movements), [movements])

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="sub">Live overview of the Swissen warehouse operation</p>
        </div>
        <div className="page-actions">
          {can('movement.record') && (
            <button className="btn btn-primary" onClick={() => go('movements')}>
              New movement
            </button>
          )}
        </div>
      </header>

      <div className="stats-grid">
        <StatCard
          tone="green"
          label="Total units on hand"
          value={totalUnits.toLocaleString()}
          sub={`across ${products.length} SKUs`}
          icon={<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 7l8-4 8 4-8 4-8-4zm-2 5l10 5 10-5M6 12v5c0 1 3 3 6 3s6-2 6-3v-5" fill="currentColor" /></svg>}
        />
        <StatCard
          tone="blue"
          label="Inventory value"
          value={currency(totalValue)}
          sub="at cost"
          icon={<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2l3 6 6 .9-4.5 4.3 1 6.3-5.5-3-5.5 3 1-6.3L3 8.9 9 8l3-6z" fill="currentColor" /></svg>}
        />
        <StatCard
          tone="amber"
          label="Low stock alerts"
          value={lowStock.length}
          sub={lowStock.length ? 'restock recommended' : 'all good'}
          icon={<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2L1 21h22L12 2zm0 6.5l5.5 11h-11l5.5-11zM13 16h-2v2h2v-2zm0-4h-2v3h2v-3z" fill="currentColor" /></svg>}
        />
        <StatCard
          tone="purple"
          label="Bin utilization"
          value={`${utilization}%`}
          sub="of total capacity"
          icon={<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 3h8v8H3V3zm10 0h8v8h-8V3zM3 13h8v8H3v-8zm10 0h8v8h-8v-8z" fill="currentColor" /></svg>}
        />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Movement trend · 14 days</h3>
            <div className="legend">
              <span className="legend-item"><i className="dot dot-green" /> Inbound</span>
              <span className="legend-item"><i className="dot dot-blue" /> Outbound</span>
              <span className="legend-item muted">today: +{today.in} / −{today.out}</span>
            </div>
          </div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#262a33" vertical={false} />
                <XAxis dataKey="label" stroke="#8b93a1" fontSize={11} tickLine={false} />
                <YAxis stroke="#8b93a1" fontSize={11} tickLine={false} />
                <Tooltip
                  contentStyle={{ background: '#171a21', border: '1px solid #262a33', borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: '#e6e9ef' }}
                />
                <Area type="monotone" dataKey="inbound" stroke="#10b981" fill="url(#gIn)" strokeWidth={2} />
                <Area type="monotone" dataKey="outbound" stroke="#38bdf8" fill="url(#gOut)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><h3>Stock by category</h3></div>
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={3}
                >
                  {categoryData.map((_, i) => (
                    <Cell key={i} fill={CAT_COLORS[i % CAT_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#171a21', border: '1px solid #262a33', borderRadius: 8, fontSize: 12 }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head"><h3>Top SKUs by inventory value</h3></div>
          <div className="chart chart-sm">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topValue} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#262a33" vertical={false} />
                <XAxis dataKey="name" stroke="#8b93a1" fontSize={11} tickLine={false} />
                <YAxis stroke="#8b93a1" fontSize={11} tickLine={false} />
                <Tooltip
                  formatter={(v) => currency(v)}
                  contentStyle={{ background: '#171a21', border: '1px solid #262a33', borderRadius: 8, fontSize: 12 }}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                <Bar dataKey="value" fill="#a78bfa" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Attention needed</h3>
            <button className="link-btn" onClick={() => go('inventory')}>View inventory</button>
          </div>
          {lowStock.length === 0 && expiringLots.length === 0 ? (
            <div className="list-empty">No alerts — all SKUs above reorder level and nothing expiring soon.</div>
          ) : (
            <div className="alert-list">
              {lowStock.map((p) => (
                <div className="alert-row" key={p.id}>
                  <div className="alert-main">
                    <span className="sku">{p.sku}</span>
                    <span className="alert-name">{p.name}</span>
                  </div>
                  <div className="alert-meta">
                    <span className="alert-level">{p.stock} on hand</span>
                    <Badge variant="low">reorder at {p.reorderLevel}</Badge>
                  </div>
                </div>
              ))}
              {expiringLots.map((l) => {
                const p = products.find((x) => x.id === l.productId)
                const days = Math.ceil((new Date(l.expiry) - Date.now()) / 86400000)
                return (
                  <div className="alert-row" key={l.id}>
                    <div className="alert-main">
                      <span className="sku">{l.lotNo}</span>
                      <span className="alert-name">{p ? p.name : '—'}</span>
                    </div>
                    <div className="alert-meta">
                      <span className="alert-level">{l.qty} units · {days} day{days === 1 ? '' : 's'} left</span>
                      <Badge variant="low">expiring</Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-head">
            <h3>Open orders</h3>
            <button className="link-btn" onClick={() => go('orders')}>All orders</button>
          </div>
          {openOrders.length === 0 ? (
            <div className="list-empty">No open purchase or sales orders.</div>
          ) : (
            <div className="alert-list">
              {openOrders.map((o) => {
                const remaining = o.lines.reduce((s, l) => s + (o.type === 'po' ? l.qty - l.received : l.qty - l.shipped), 0)
                return (
                  <div className="alert-row" key={o.id}>
                    <div className="alert-main">
                      <span className="sku">{o.ref}</span>
                      <span className="alert-name">{o.counterparty}</span>
                    </div>
                    <div className="alert-meta">
                      <span className="alert-level">{remaining} units to {o.type === 'po' ? 'receive' : 'ship'}</span>
                      <Badge variant={o.type === 'po' ? 'inbound' : 'outbound'}>{o.type.toUpperCase()}</Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <h3>Cold chain</h3>
            <button className="link-btn" onClick={() => go('zones')}>Zones</button>
          </div>
          {coldZones.length === 0 ? (
            <div className="list-empty">No cold storage zones configured.</div>
          ) : (
            <div className="alert-list">
              {coldZones.map((z) => {
                const ok = z.lastTemp !== undefined && z.lastTemp >= 0 && z.lastTemp <= 8
                return (
                  <div className="alert-row" key={z.id}>
                    <div className="alert-main">
                      <span className="alert-name">{z.name}</span>
                      <span className="alert-level">{z.bins.length} bins</span>
                    </div>
                    <div className="alert-meta">
                      <span className="alert-level">
                        {z.lastTemp !== undefined ? `${z.lastTemp}°C` : 'no reading yet'}
                      </span>
                      <Badge variant={ok ? 'ok' : 'low'}>{ok ? 'in range' : 'check'}</Badge>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
