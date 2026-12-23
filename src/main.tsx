import { AdminView } from './components/admin'
import { Choice } from './components/ui/choice'
import { Label } from './components/ui/label'
import { Tabs, TabsList, TabsTrigger, TabsContent } from './components/ui/tabs'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  RouterProvider,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  CircleHelp,
  History,
  LayoutGrid,
  Link2,
  LogIn,
  LogOut,
  Plus,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react'
import {
  Activity,
  Avatar,
  Avatars,
  GroupBalance,
  GroupCover,
  Summary,
  themeMetadata,
} from './components/visuals'
import { Editor, SignIn, type AuthConfig, type Panel } from './components/forms'
import { Modal } from './components/ui/dialog'
import { Button } from './components/ui/button'
import { api, authClient, demoViewer, readDemo, writeDemo } from './data'
import {
  balances,
  formatMoney,
  simplify,
  type Currency,
  type Dashboard,
  type Group,
  type Viewer,
} from './domain'
import './styles.css'

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } })
const navigation = [
  { to: '/', label: 'Overview', Icon: LayoutGrid },
  { to: '/groups', label: 'Groups', Icon: Users },
  { to: '/friends', label: 'Friends', Icon: UserPlus },
  { to: '/activity', label: 'Activity', Icon: History },
] as const
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

function Brand() {
  return (
    <Link to="/" className="brand" aria-label="SplitFree home">
      <span className="brand-icon">
        <Wallet size={20} strokeWidth={2.4} />
      </span>
      <span>
        Split<span>Free</span>
        <small>SHARED EXPENSES</small>
      </span>
    </Link>
  )
}

function GroupCards({ groups, viewer }: { groups: Group[]; viewer: Viewer }) {
  return (
    <div className="groups-grid">
      {groups.map((group) => (
        <Link to="/groups/$id" params={{ id: group.id }} className="group-card" key={group.id}>
          <GroupCover theme={group.theme} />
          <div className="group-card-body">
            <div className="group-card-title">
              <strong>{group.name}</strong>
              <ChevronRight size={17} />
            </div>
            <div className="group-card-type">
              {themeMetadata[group.theme].label} <span>·</span> {group.members.length}{' '}
              {group.members.length === 1 ? 'member' : 'members'}
            </div>
            <div className="group-card-bottom">
              <Avatars people={group.members} />
              <GroupBalance group={group} viewer={viewer} />
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}

function Heading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="page-heading">
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </div>
  )
}

function GroupView({
  group,
  viewer,
  open,
  saveFriend,
  signIn,
  dashboard,
}: {
  group: Group
  viewer: Viewer
  open: (panel: Panel) => void
  signIn: () => void
  saveFriend: (id: string) => void
  dashboard: Dashboard
}) {
  const totals = balances(group)
  const transfers = simplify(group)
  const owner = group.ownerId === viewer.id
  const preview = viewer.id === demoViewer.id
  const name = (id: string) => group.members.find((member) => member.id === id)?.name ?? 'Member'
  return (
    <>
      <Link className="back-link" to="/groups">
        <ArrowLeft size={16} /> All groups
      </Link>
      <div className="group-heading">
        <Heading
          title={group.name}
          subtitle={
            themeMetadata[group.theme].label + ' · ' + group.members.length + ' members · ' + group.currency
          }
        />
        {owner && (
          <Button
            variant="outline"
            onClick={() => (preview ? signIn() : open({ type: 'invite', groupId: group.id }))}
          >
            <Link2 size={17} /> Invite
          </Button>
        )}
      </div>
      <GroupCover theme={group.theme} />
      <Tabs defaultValue="expenses">
        <div className="group-toolbar">
          <TabsList className="tabs" aria-label="Group sections">
            {(['expenses', 'balances', 'members'] as const).map((item) => (
              <TabsTrigger key={item} value={item}>
                {item}
              </TabsTrigger>
            ))}
          </TabsList>
          {group.members.length > 1 && (
            <Button
              variant="outline"
              size="small"
              onClick={() => open({ type: 'settlement', groupId: group.id })}
            >
              Settle up
            </Button>
          )}
        </div>
        <TabsContent value="expenses">
          <Activity viewer={viewer} open={open} groups={[group]} />
        </TabsContent>
        <TabsContent value="balances">
          <div className="detail-grid">
            <section className="surface">
              <h2>Member balances</h2>
              {group.members.map((member, index) => {
                const balance = totals.get(member.id) ?? 0
                return (
                  <div className="detail-row" key={member.id}>
                    <Avatar name={member.name} index={index} />
                    <strong>{member.name}</strong>
                    <span className={balance >= 0 ? 'positive' : 'negative'}>
                      {formatMoney(balance, group.currency)}
                    </span>
                  </div>
                )
              })}
            </section>
            <section className="surface">
              <h2>Suggested payments</h2>
              {!transfers.length && <p className="muted">Everyone is settled up.</p>}
              {transfers.map((transfer) => (
                <div className="detail-row payment-row" key={transfer.from + transfer.to}>
                  <div>
                    <strong>
                      {name(transfer.from)} → {name(transfer.to)}
                    </strong>
                    <span>{formatMoney(transfer.amount, group.currency)}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="small"
                    onClick={() => open({ type: 'settlement', groupId: group.id, transfer })}
                  >
                    Record
                  </Button>
                </div>
              ))}
            </section>
          </div>
        </TabsContent>
        <TabsContent value="members">
          <section className="surface">
            <div className="section-heading">
              <h2>Members</h2>
              {owner && (
                <Button
                  size="small"
                  variant="outline"
                  onClick={() => open({ type: 'guest', groupId: group.id })}
                >
                  <UserPlus size={16} /> Add guest
                </Button>
              )}
            </div>
            {group.members.map((member, index) => (
              <div className="detail-row" key={member.id}>
                <Avatar name={member.name} index={index} />
                <strong>{member.name}</strong>
                <span className="muted">
                  {member.userId === viewer.id ? 'You' : member.userId ? 'Member' : 'Guest'}
                </span>
                {!preview && !member.userId && owner && (
                  <Button
                    variant="ghost"
                    size="small"
                    onClick={() => open({ type: 'invite', groupId: group.id, memberId: member.id })}
                  >
                    Invite guest
                  </Button>
                )}
                {member.userId &&
                  member.userId !== viewer.id &&
                  !dashboard.friends.some((friend) => friend.userId === member.userId) && (
                    <Button variant="ghost" size="small" onClick={() => saveFriend(member.id)}>
                      Save friend
                    </Button>
                  )}
              </div>
            ))}
          </section>
        </TabsContent>
      </Tabs>
    </>
  )
}

function InviteView({
  token,
  signedIn,
  signIn,
  afterJoin,
}: {
  token: string
  signedIn: boolean
  signIn: () => void
  afterJoin: (id: string) => Promise<void>
}) {
  const join = useMutation({
    mutationFn: () => api<{ id: string }>('/invites/accept', { token }),
    onSuccess: ({ id }) => afterJoin(id),
  })
  return (
    <section className="surface centered-card">
      <span className="summary-icon income">
        <Link2 size={24} />
      </span>
      <h1>Join a group</h1>
      <p>Accept your SplitFree invitation to see the group and share expenses.</p>
      {join.error && (
        <p role="alert" className="form-error">
          {join.error.message}
        </p>
      )}
      <Button disabled={join.isPending} onClick={() => (signedIn ? join.mutate() : signIn())}>
        {join.isPending ? 'Joining…' : signedIn ? 'Accept invitation' : 'Sign in to join'}
      </Button>
    </section>
  )
}

function Shell() {
  const location = useLocation()
  const navigate = useNavigate()
  const query = useQueryClient()
  const session = authClient.useSession()
  const viewer = session.data?.user ?? demoViewer
  const demo = !session.data?.user
  const [panel, setPanel] = useState<Panel>()
  const [signIn, setSignIn] = useState(new URLSearchParams(window.location.search).has('signin'))
  const [help, setHelp] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt>()
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches)
  const [currencyChoice, setCurrencyChoice] = useState<Currency>()
  const [notice, setNotice] = useState('')
  const pathname = location.pathname
  const admin = pathname === '/admin'
  const dashboardQuery = useQuery({
    queryKey: ['dashboard', viewer.id],
    queryFn: () => (demo ? Promise.resolve(readDemo()) : api<Dashboard>('/dashboard')),
    networkMode: 'always',
    enabled: !session.isPending && !admin,
  })
  const providers = useQuery({
    queryKey: ['config'],
    queryFn: () => api<AuthConfig>('/config'),
    enabled: signIn,
  })
  const dashboard = dashboardQuery.data
  const groupId = pathname.startsWith('/groups/') ? pathname.split('/')[2] : undefined
  const token = pathname.startsWith('/join/') ? pathname.split('/')[2] : undefined
  const currentGroup = dashboard?.groups.find((group) => group.id === groupId)
  const active = groupId ? '/groups' : pathname
  const currentTitle =
    navigation.find((item) => item.to === active)?.label ?? (admin ? 'Admin' : 'Invitation')

  useEffect(() => {
    const capture = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPrompt)
    }
    const finish = () => {
      setInstalled(true)
      setInstallPrompt(undefined)
    }
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', finish)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', finish)
    }
  }, [])

  async function save(path: string, data: unknown) {
    const result = demo ? await writeDemo(path, data) : await api<{ id?: string; token?: string }>(path, data)
    if (path.endsWith('/invites')) return result
    await query.invalidateQueries({ queryKey: ['dashboard', viewer.id] })
    if (path === '/groups' && result.id) await navigate({ to: '/groups/$id', params: { id: result.id } })
    return result
  }

  async function install() {
    if (!installPrompt) {
      setHelp(true)
      return
    }
    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setInstalled(true)
    } catch {
      setHelp(true)
    } finally {
      setInstallPrompt(undefined)
    }
  }

  const addExpense = () =>
    setPanel(dashboard?.groups.length ? { type: 'expense', groupId: currentGroup?.id } : { type: 'group' })
  const availableCurrencies = [...new Set(dashboard?.groups.map((group) => group.currency))]
  const currency =
    currencyChoice && availableCurrencies.includes(currencyChoice)
      ? currencyChoice
      : (availableCurrencies[0] ?? 'INR')

  if (session.isPending)
    return (
      <main className="main" role="status">
        Loading SplitFree…
      </main>
    )
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Main navigation">
          {navigation.map(({ to, label, Icon }) => (
            <Link className={'nav-link ' + (active === to ? 'nav-active' : '')} key={to} to={to}>
              <Icon size={19} />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!installed && (
            <Button variant="plain" className="nav-link" onClick={install}>
              <ArrowDownToLine size={18} /> Install app
            </Button>
          )}
          <Button variant="plain" className="nav-link" onClick={() => setHelp(true)}>
            <CircleHelp size={18} /> Help
          </Button>
          <div className="sidebar-profile">
            <Avatar name={viewer.name} />
            <div>
              <strong>{viewer.name}</strong>
              <span>{demo ? 'Demo workspace' : 'Personal workspace'}</span>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="breadcrumb">
            Workspace <ChevronRight size={14} /> <strong>{currentTitle}</strong>
          </span>
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="top-actions">
            {!installed && (
              <Button
                className="mobile-install"
                size="icon"
                variant="ghost"
                aria-label="Install app"
                onClick={install}
              >
                <ArrowDownToLine size={18} />
              </Button>
            )}
            {demo ? (
              <Button variant="outline" size="small" onClick={() => setSignIn(true)}>
                <LogIn size={16} /> Sign in
              </Button>
            ) : (
              <Button
                variant="outline"
                size="small"
                onClick={async () => {
                  try {
                    const result = await authClient.signOut()
                    if (result.error) throw new Error(result.error.message)
                    query.removeQueries({ queryKey: ['dashboard', viewer.id] })
                    query.removeQueries({ queryKey: ['admin-stats', viewer.id] })
                    window.location.assign('/')
                  } catch {
                    setNotice('Sign-out failed. Try again.')
                  }
                }}
              >
                <LogOut size={16} /> Sign out
              </Button>
            )}
            {!admin && (
              <Button variant="default" size="small" onClick={addExpense} className="top-expense">
                <Plus size={17} /> Add expense
              </Button>
            )}
          </div>
        </header>
        <main className="main">
          {demo && !token && !admin && !session.isPending && (
            <p className="demo-note">Demo workspace · Changes stay in this browser</p>
          )}
          {notice && (
            <p className="notice" role="status">
              {notice}{' '}
              <Button variant="plain" onClick={() => setNotice('')}>
                Dismiss
              </Button>
            </p>
          )}
          {admin ? (
            <AdminView viewerId={session.data?.user.id} signIn={() => setSignIn(true)} />
          ) : token ? (
            session.isPending ? (
              <p className="muted">Checking your session…</p>
            ) : (
              <InviteView
                token={token}
                signedIn={!demo}
                signIn={() => setSignIn(true)}
                afterJoin={async (id) => {
                  await query.invalidateQueries({ queryKey: ['dashboard', viewer.id] })
                  await navigate({ to: '/groups/$id', params: { id } })
                }}
              />
            )
          ) : dashboardQuery.isError ? (
            <section className="surface centered-card">
              <h1>Couldn’t load your workspace</h1>
              <p>{dashboardQuery.error.message}</p>
              <Button onClick={() => dashboardQuery.refetch()}>Try again</Button>
            </section>
          ) : !dashboard ? (
            <p className="muted" role="status">
              Loading your workspace…
            </p>
          ) : pathname === '/' ? (
            <>
              <Heading
                title={'Welcome back, ' + viewer.name.split(' ')[0]}
                subtitle="Here’s where you stand with your shared expenses."
              />
              <section className="balance-section" aria-label="Balance summary">
                {availableCurrencies.length > 1 && (
                  <Label className="currency-choice">
                    Balance currency{' '}
                    <Choice
                      label="Balance currency"
                      value={currency}
                      onValueChange={(value) => setCurrencyChoice(value as Currency)}
                      items={availableCurrencies.map((value) => ({ value, label: value }))}
                    />
                  </Label>
                )}
                <Summary groups={dashboard.groups} viewer={viewer} currency={currency} />
              </section>
              <section className="dashboard-section">
                <div className="section-heading">
                  <div>
                    <h2>Your groups</h2>
                    <p>Manage expenses together.</p>
                  </div>
                  <Button variant="outline" size="small" onClick={() => setPanel({ type: 'group' })}>
                    <Plus size={17} /> New group
                  </Button>
                </div>
                {dashboard.groups.length ? (
                  <GroupCards groups={dashboard.groups.slice(0, 3)} viewer={viewer} />
                ) : (
                  <div className="empty-inline">
                    <Users size={20} /> Create a group to start splitting expenses.
                  </div>
                )}
              </section>
              <section className="dashboard-section">
                <div className="section-heading">
                  <div>
                    <h2>Recent activity</h2>
                    <p>The latest expenses and payments.</p>
                  </div>
                  <Link to="/activity" className="text-link">
                    View all <ArrowRight size={16} />
                  </Link>
                </div>
                <Activity viewer={viewer} open={setPanel} groups={dashboard.groups} limit={4} />
              </section>
            </>
          ) : pathname === '/groups' ? (
            <>
              <div className="group-heading">
                <Heading title="Groups" subtitle="Manage shared expenses by trip, household or occasion." />
                <Button size="small" onClick={() => setPanel({ type: 'group' })}>
                  <Plus size={17} /> New group
                </Button>
              </div>
              {dashboard.groups.length ? (
                <GroupCards groups={dashboard.groups} viewer={viewer} />
              ) : (
                <div className="empty-inline">
                  <Users size={20} /> Create your first group to start.
                </div>
              )}
            </>
          ) : groupId ? (
            currentGroup ? (
              <GroupView
                key={groupId}
                group={currentGroup}
                viewer={viewer}
                open={setPanel}
                signIn={() => setSignIn(true)}
                dashboard={dashboard}
                saveFriend={async (memberId) => {
                  try {
                    await save('/groups/' + groupId + '/friends/' + memberId, {})
                    setNotice('Friend saved.')
                  } catch (error) {
                    setNotice(error instanceof Error ? error.message : 'Could not save friend.')
                  }
                }}
              />
            ) : (
              <Heading
                title="Group unavailable"
                subtitle="Open Groups to see the groups in this workspace."
              />
            )
          ) : pathname === '/friends' ? (
            <>
              <div className="group-heading">
                <Heading title="Friends" subtitle="Keep the people you split expenses with in one place." />
                <Button size="small" onClick={() => setPanel({ type: 'friend' })}>
                  <UserPlus size={17} /> Add friend
                </Button>
              </div>
              {dashboard.friends.length ? (
                <div className="surface">
                  {dashboard.friends.map((friend, index) => (
                    <div className="detail-row" key={friend.id}>
                      <Avatar name={friend.name} index={index} />
                      <strong>{friend.name}</strong>
                      <span className="muted">{friend.userId ? 'SplitFree member' : 'Saved contact'}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-inline">
                  <Users size={20} /> Add a friend or save someone from a group’s member list.
                </div>
              )}
            </>
          ) : pathname === '/activity' ? (
            <>
              <Heading title="Activity" subtitle="Expenses and settlements across all your groups." />
              <Activity viewer={viewer} open={setPanel} groups={dashboard.groups} />
            </>
          ) : (
            <Heading title="Page not found" subtitle="Use the navigation to return to your workspace." />
          )}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map(({ to, Icon, label }) => (
          <Link className={active === to ? 'nav-active' : ''} to={to} key={to}>
            <Icon size={20} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      {!token && !admin && (
        <Button className="floating-expense" aria-label="Add expense" onClick={addExpense}>
          <Plus size={25} />
        </Button>
      )}
      {panel && dashboard && (
        <Editor
          panel={panel}
          dashboard={dashboard}
          viewerId={viewer.id}
          save={save}
          close={() => setPanel(undefined)}
        />
      )}
      {signIn && (
        <SignIn
          providers={providers.data}
          destination={token || admin ? pathname : '/'}
          onClose={() => setSignIn(false)}
        />
      )}
      {help && (
        <Modal title="Using SplitFree" onClose={() => setHelp(false)}>
          <div className="help-content">
            <p>
              <strong>Install SplitFree</strong> Use your browser’s install option. In Safari on iPhone, open
              Share and choose Add to Home Screen.
            </p>
            <p>
              <strong>Share expenses</strong> Create a group, invite friends or add guests, then record who
              paid and who shares the cost.
            </p>
            <p>
              <strong>Settle up</strong> Open a group’s balances to see suggested repayments. Record payments
              after they happen.
            </p>
            {demo && (
              <p>
                <strong>Demo workspace</strong> Your changes stay in this browser. Sign in to start a separate
                workspace and share live groups.
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}

const root = createRootRoute({ component: Shell, notFoundComponent: Shell })
const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/' }),
  createRoute({ getParentRoute: () => root, path: '/groups' }),
  createRoute({ getParentRoute: () => root, path: '/groups/$id' }),
  createRoute({ getParentRoute: () => root, path: '/friends' }),
  createRoute({ getParentRoute: () => root, path: '/activity' }),
  createRoute({ getParentRoute: () => root, path: '/admin' }),
  createRoute({ getParentRoute: () => root, path: '/join/$token' }),
])
const router = createRouter({ routeTree, defaultNotFoundComponent: Shell })
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
