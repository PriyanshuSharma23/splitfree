import { useQuery } from '@tanstack/react-query'
import { BarChart3, CalendarDays, RefreshCw, ReceiptText, Users, Wallet } from 'lucide-react'
import { api } from '../data'
import type { AdminStats } from '../domain'
import { Button } from './ui/button'

const metrics = [
  { key: 'users', label: 'Registered users', Icon: Users },
  { key: 'signups7Days', label: 'Signups in the last 7 days', Icon: CalendarDays },
  { key: 'signups30Days', label: 'Signups in the last 30 days', Icon: CalendarDays },
  { key: 'groups', label: 'Groups', Icon: BarChart3 },
  { key: 'expenses', label: 'Active expenses', Icon: ReceiptText },
  { key: 'settlements', label: 'Settlements', Icon: Wallet },
] as const

export function AdminView({ viewerId, signIn }: { viewerId?: string; signIn: () => void }) {
  const stats = useQuery({
    queryKey: ['admin-stats', viewerId],
    queryFn: () => api<AdminStats>('/admin/stats'),
    enabled: Boolean(viewerId),
    retry: false,
    gcTime: 0,
  })

  if (!viewerId)
    return (
      <section className="surface centered-card">
        <h1>SplitFree admin</h1>
        <p>Sign in with the site owner’s SplitFree account.</p>
        <Button onClick={signIn}>Sign in</Button>
      </section>
    )
  if (stats.isError)
    return (
      <section className="surface centered-card">
        <h1>SplitFree admin</h1>
        <p role="alert">{stats.error.message}</p>
        <Button variant="outline" onClick={() => stats.refetch()}>
          Try again
        </Button>
      </section>
    )
  if (!stats.data) return <p role="status">Loading admin stats…</p>

  const snapshot = stats.data
  const time = new Date(snapshot.checkedAt)
  return (
    <section aria-labelledby="admin-heading">
      <div className="group-heading">
        <div className="page-heading">
          <h1 id="admin-heading">SplitFree admin</h1>
          <p>
            Updated <time dateTime={snapshot.checkedAt}>{time.toLocaleString()}</time>
          </p>
        </div>
        <Button size="small" variant="outline" disabled={stats.isFetching} onClick={() => stats.refetch()}>
          <RefreshCw size={16} /> Refresh
        </Button>
      </div>
      <dl className="admin-grid">
        {metrics.map(({ key, label, Icon }) => (
          <div className="summary-card" key={key}>
            <span className="summary-icon income">
              <Icon size={19} aria-hidden="true" />
            </span>
            <div>
              <dt>{label}</dt>
              <dd>
                <strong>{snapshot[key].toLocaleString()}</strong>
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  )
}
