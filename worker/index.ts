import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { betterAuth } from 'better-auth/minimal'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { z, ZodError, type ZodType } from 'zod'
import {
  expenseInput,
  resolveExpenses,
  friendInput,
  groupInput,
  guestInput,
  inviteInput,
  makeExpense,
  makeSettlement,
  settlementInput,
  type Dashboard,
  type AdminStats,
  type Group,
  type Viewer,
} from '../src/domain'
import * as schema from './schema'

const { groups, friends, members, expenses, settlements, invites } = schema
type Bindings = {
  DB: D1Database
  BETTER_AUTH_URL?: string
  BETTER_AUTH_SECRET?: string
  LOCAL_EMAIL_AUTH?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  ADMIN_GITHUB_ACCOUNT_ID?: string
}
const database = (env: Bindings) => drizzle(env.DB, { schema })
const cryptoId = () => crypto.randomUUID()
const now = () => new Date().toISOString()

function providers(env: Bindings) {
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    github: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    email:
      env.LOCAL_EMAIL_AUTH === 'true' &&
      ['localhost', '127.0.0.1'].includes(new URL(env.BETTER_AUTH_URL ?? 'http://invalid').hostname),
  }
}

function auth(env: Bindings) {
  if (!env.BETTER_AUTH_URL || !env.BETTER_AUTH_SECRET)
    throw new HTTPException(503, { message: 'Sign-in is not configured.' })
  const enabled = providers(env)
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(database(env), { provider: 'sqlite' }),
    emailAndPassword: { enabled: enabled.email },
    socialProviders: {
      ...(enabled.google && {
        google: { clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET! },
      }),
      ...(enabled.github && {
        github: { clientId: env.GITHUB_CLIENT_ID!, clientSecret: env.GITHUB_CLIENT_SECRET! },
      }),
    },
    account: { encryptOAuthTokens: true },
  })
}

const app = new Hono<{
  Bindings: Bindings
  Variables: { viewer: Viewer; db: ReturnType<typeof database> }
}>().basePath('/api')
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  if (c.req.raw.method !== 'GET' && c.req.raw.method !== 'HEAD') {
    const origin = c.req.header('Origin')
    const expected = new URL(c.env.BETTER_AUTH_URL ?? c.req.url).origin
    if (origin && origin !== expected) return c.json({ error: 'Invalid request origin.' }, 403)
  }
  await next()
})

app.get('/config', (c) => c.json(providers(c.env)))
app.on(['GET', 'POST'], '/auth/*', (c) => auth(c.env).handler(c.req.raw))
app.use('*', async (c, next) => {
  const session = await auth(c.env).api.getSession({ headers: c.req.raw.headers })
  if (!session) return c.json({ error: 'Sign in to continue.' }, 401)
  c.set('viewer', { id: session.user.id, name: session.user.name })
  c.set('db', database(c.env))
  await next()
})

app.get('/admin/stats', async (c) => {
  const { DB, ADMIN_GITHUB_ACCOUNT_ID: owner } = c.env
  const allowed =
    owner &&
    (await DB.prepare("SELECT 1 FROM account WHERE provider_id = 'github' AND account_id = ? AND user_id = ?")
      .bind(owner, c.get('viewer').id)
      .first())
  if (!allowed) throw new HTTPException(403, { message: 'This page is restricted to the site owner.' })

  const timestamp = Date.now()
  const day = 86_400_000
  const totals = await DB.prepare(
    `SELECT count(*) AS users,
      count(CASE WHEN created_at >= ? THEN 1 END) AS signups7Days,
      count(CASE WHEN created_at >= ? THEN 1 END) AS signups30Days,
      (SELECT count(*) FROM groups) AS groups,
      (SELECT count(*) FROM expenses WHERE deleted_at IS NULL) AS expenses,
      (SELECT count(*) FROM settlements) AS settlements
    FROM user`,
  )
    .bind(timestamp - 7 * day, timestamp - 30 * day)
    .first<Omit<AdminStats, 'checkedAt'>>()
  if (!totals) throw new HTTPException(503, { message: 'Admin stats are temporarily unavailable.' })
  return c.json({ ...totals, checkedAt: new Date(timestamp).toISOString() } satisfies AdminStats)
})

async function body<T>(request: Request, validator: ZodType<T>) {
  if (!request.headers.get('content-type')?.includes('application/json')) {
    throw new HTTPException(415, { message: 'Send JSON for this request.' })
  }
  try {
    return validator.parse(await request.json())
  } catch (error) {
    if (error instanceof ZodError) throw error
    throw new HTTPException(400, { message: 'Invalid JSON.' })
  }
}

type Db = ReturnType<typeof database>
function memberGroups(db: Db, userId: string) {
  return db.select({ id: members.groupId }).from(members).where(eq(members.userId, userId))
}

async function groupAccess(db: Db, groupId: string, viewer: Viewer, ownerOnly = false) {
  const [group] = await db
    .select()
    .from(groups)
    .where(and(eq(groups.id, groupId), inArray(groups.id, memberGroups(db, viewer.id))))
  if (!group) throw new HTTPException(404, { message: 'Group not found.' })
  if (ownerOnly && group.ownerId !== viewer.id)
    throw new HTTPException(403, { message: 'Only the group owner can do that.' })
  return group
}

app.get('/dashboard', async (c) => {
  const db = c.get('db')
  const { id } = c.get('viewer')
  const accessibleIds = memberGroups(db, id)
  const [groupRows, memberRows, expenseRows, settlementRows, friendRows] = await db.batch([
    db.select().from(groups).where(inArray(groups.id, accessibleIds)).orderBy(groups.name),
    db.select().from(members).where(inArray(members.groupId, accessibleIds)).orderBy(members.name),
    db
      .select()
      .from(expenses)
      .where(inArray(expenses.groupId, accessibleIds))
      .orderBy(desc(expenses.createdAt)),
    db
      .select()
      .from(settlements)
      .where(inArray(settlements.groupId, accessibleIds))
      .orderBy(desc(settlements.createdAt)),
    db.select().from(friends).where(eq(friends.ownerId, id)).orderBy(friends.name),
  ])
  const byId = new Map<string, Group>(
    groupRows.map((group) => [group.id, { ...group, members: [], expenses: [], settlements: [] }]),
  )
  for (const { groupId, friendId: _friendId, ...member } of memberRows)
    byId.get(groupId)?.members.push(member)
  for (const { groupId, ...expense } of expenseRows) byId.get(groupId)?.expenses.push(expense)
  for (const { groupId, ...settlement } of settlementRows) byId.get(groupId)?.settlements.push(settlement)
  return c.json({
    groups: [...byId.values()].map(resolveExpenses),
    friends: friendRows.map(({ ownerId: _ownerId, ...friend }) => friend),
  } satisfies Dashboard)
})

app.post('/groups', async (c) => {
  const data = await body(c.req.raw, groupInput)
  const db = c.get('db')
  const viewer = c.get('viewer')
  const id = cryptoId()
  await db.batch([
    db.insert(groups).values({ ...data, id, ownerId: viewer.id }),
    db.insert(members).values({ id: cryptoId(), groupId: id, name: viewer.name, userId: viewer.id }),
  ])
  return c.json({ id }, 201)
})

app.post('/friends', async (c) => {
  const data = await body(c.req.raw, friendInput)
  const id = cryptoId()
  await c
    .get('db')
    .insert(friends)
    .values({ ...data, id, ownerId: c.get('viewer').id, createdAt: now() })
  return c.json({ id }, 201)
})

app.post('/groups/:id/friends/:memberId', async (c) => {
  const db = c.get('db')
  const viewer = c.get('viewer')
  const { id, memberId } = c.req.param()
  await groupAccess(db, id, viewer)
  const [member] = await db
    .select()
    .from(members)
    .where(and(eq(members.id, memberId), eq(members.groupId, id)))
  if (!member?.userId || member.userId === viewer.id)
    throw new HTTPException(400, { message: 'Choose another signed-in group member.' })
  await db
    .insert(friends)
    .values({
      id: cryptoId(),
      name: member.name,
      userId: member.userId,
      ownerId: viewer.id,
      createdAt: now(),
    })
    .onConflictDoNothing()
  return c.json({ ok: true })
})

app.post('/groups/:id/guests', async (c) => {
  const db = c.get('db')
  const viewer = c.get('viewer')
  const group = await groupAccess(db, c.req.param('id'), viewer, true)
  const data = await body(c.req.raw, guestInput)
  const [friend] = data.friendId
    ? await db
        .select()
        .from(friends)
        .where(and(eq(friends.id, data.friendId), eq(friends.ownerId, viewer.id)))
    : []
  if (data.friendId && !friend) throw new HTTPException(404, { message: 'Friend not found.' })
  const id = cryptoId()
  const result = await db
    .insert(members)
    .values({
      id,
      groupId: group.id,
      name: friend?.name ?? data.name,
      friendId: friend?.id,
    })
    .onConflictDoNothing()
  if (!result.meta.changes) throw new HTTPException(409, { message: 'That friend is already in this group.' })
  return c.json({ id }, 201)
})

app.post('/groups/:id/invites', async (c) => {
  const db = c.get('db')
  const group = await groupAccess(db, c.req.param('id'), c.get('viewer'), true)
  const data = await body(c.req.raw, guestInput.pick({ friendId: true }))
  if (data.friendId) {
    const [guest] = await db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, data.friendId), eq(members.groupId, group.id), isNull(members.userId)))
    if (!guest) throw new HTTPException(404, { message: 'Guest not found.' })
  }
  const token = cryptoId()
  await db
    .insert(invites)
    .values({ token, groupId: group.id, expiresAt: Date.now() + 7 * 86_400_000, memberId: data.friendId })
  return c.json({ token }, 201)
})

app.post('/invites/accept', async (c) => {
  const { token } = await body(c.req.raw, inviteInput)
  const db = c.get('db')
  const viewer = c.get('viewer')
  const [invite] = await db.select().from(invites).where(eq(invites.token, token))
  if (!invite || invite.expiresAt <= Date.now())
    throw new HTTPException(404, { message: 'This invite is invalid or expired.' })
  const [existing] = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.groupId, invite.groupId), eq(members.userId, viewer.id)))
  if (existing && (!invite.memberId || invite.memberId === existing.id)) return c.json({ id: invite.groupId })
  if (invite.memberId) {
    if (existing)
      throw new HTTPException(409, { message: 'Your account already has a separate place in this group.' })
    const result = await c.env.DB.prepare(
      'UPDATE members SET user_id = ? WHERE id = ? AND user_id IS NULL AND NOT EXISTS (SELECT 1 FROM members WHERE group_id = ? AND user_id = ?)',
    )
      .bind(viewer.id, invite.memberId, invite.groupId, viewer.id)
      .run()
    if (!result.meta.changes)
      throw new HTTPException(409, { message: 'This guest invitation has already been used.' })
  } else {
    await db
      .insert(members)
      .values({ id: cryptoId(), groupId: invite.groupId, name: viewer.name, userId: viewer.id })
      .onConflictDoNothing()
  }
  return c.json({ id: invite.groupId })
})

app.get('/groups/:id/expenses/:expenseId/history', async (c) => {
  const db = c.get('db')
  const { id, expenseId } = c.req.param()
  await groupAccess(db, id, c.get('viewer'))
  const [current] = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.groupId, id), eq(expenses.id, expenseId)))
  if (!current) throw new HTTPException(404, { message: 'Expense not found.' })
  const rows = await c.env.DB.prepare(
    'SELECT snapshot FROM expense_versions WHERE expense_id = ? AND revision < ? ORDER BY revision DESC',
  )
    .bind(expenseId, current.revision)
    .all<{ snapshot: string }>()
  return c.json([current, ...rows.results.map((row) => JSON.parse(row.snapshot))])
})

app.post('/groups/:id/expenses/:expenseId/delete', async (c) => {
  const db = c.get('db')
  const viewer = c.get('viewer')
  const { id, expenseId } = c.req.param()
  await groupAccess(db, id, viewer)
  const { revision } = await body(c.req.raw, z.object({ revision: z.number().int().nonnegative() }))
  const deletedAt = now()
  const result = await db
    .update(expenses)
    .set({ deletedAt, changedAt: deletedAt, changedBy: viewer.name, revision: revision + 1 })
    .where(
      and(
        eq(expenses.id, expenseId),
        eq(expenses.groupId, id),
        eq(expenses.revision, revision),
        isNull(expenses.deletedAt),
      ),
    )
  if (!result.meta.changes)
    throw new HTTPException(409, {
      message: 'This expense changed or was deleted. Refresh to see the latest version.',
    })
  return c.json({ id: expenseId })
})

app.post('/groups/:id/expenses/:expenseId?', async (c) => {
  const db = c.get('db')
  const group = await groupAccess(db, c.req.param('id'), c.get('viewer'))
  const data = await body(c.req.raw, expenseInput)
  const groupMembers = await db.select().from(members).where(eq(members.groupId, group.id))
  const expenseId = c.req.param('expenseId')
  const self = groupMembers.find((member) => member.userId === c.get('viewer').id)
  if (!self) throw new HTTPException(403, { message: 'Group membership required.' })
  let expectedPayers = [{ memberId: self.id, amount: data.total }]
  if (expenseId) {
    const [original] = await db
      .select({ payers: expenses.payers, revision: expenses.revision, deletedAt: expenses.deletedAt })
      .from(expenses)
      .where(and(eq(expenses.id, expenseId), eq(expenses.groupId, group.id)))
    if (!original || original.deletedAt || original.revision !== (data.revision ?? 0))
      throw new HTTPException(409, {
        message: 'Expense changed or unavailable. Refresh and reopen it to edit.',
      })
    expectedPayers =
      original.payers.length === 1
        ? [{ memberId: original.payers[0].memberId, amount: data.total }]
        : original.payers
  }
  if (
    data.payers.length !== expectedPayers.length ||
    expectedPayers.some(
      (row, index) =>
        row.memberId !== data.payers[index].memberId || row.amount !== data.payers[index].amount,
    )
  ) {
    throw new HTTPException(403, {
      message: expenseId ? 'Original payers must be preserved.' : 'You can only add expenses paid by you.',
    })
  }
  let expense
  try {
    expense = makeExpense(data, groupMembers)
  } catch (error) {
    throw new HTTPException(400, { message: error instanceof Error ? error.message : 'Invalid expense.' })
  }
  const change = { changedBy: c.get('viewer').name, changedAt: expense.createdAt }
  if (expenseId) {
    const { id, createdAt, ...changes } = expense
    const revision = data.revision ?? 0
    const result = await db
      .update(expenses)
      .set({ ...changes, ...change, revision: revision + 1 })
      .where(
        and(
          eq(expenses.groupId, group.id),
          eq(expenses.id, expenseId),
          eq(expenses.revision, revision),
          isNull(expenses.deletedAt),
        ),
      )
    if (!result.meta.changes)
      throw new HTTPException(409, {
        message: 'Expense changed or unavailable. Refresh and reopen it to edit.',
      })
    return c.json({ id: expenseId })
  }
  await db.insert(expenses).values({ ...expense, ...change, groupId: group.id })
  return c.json({ id: expense.id }, 201)
})

app.post('/groups/:id/settlements', async (c) => {
  const db = c.get('db')
  const group = await groupAccess(db, c.req.param('id'), c.get('viewer'))
  const data = await body(c.req.raw, settlementInput)
  const groupMembers = await db.select().from(members).where(eq(members.groupId, group.id))
  let settlement
  try {
    settlement = makeSettlement(data, { ...group, members: groupMembers, expenses: [], settlements: [] })
  } catch (error) {
    throw new HTTPException(400, { message: error instanceof Error ? error.message : 'Invalid settlement.' })
  }
  await db.insert(settlements).values({ ...settlement, groupId: group.id })
  return c.json({ id: settlement.id }, 201)
})

app.notFound((c) => c.json({ error: 'Endpoint not found.' }, 404))
app.onError((error, c) => {
  if (error instanceof HTTPException) return c.json({ error: error.message }, error.status)
  if (error instanceof ZodError) return c.json({ error: error.issues[0]?.message ?? 'Invalid input.' }, 400)
  console.error(error)
  return c.json({ error: 'Could not complete the request. Try again.' }, 500)
})

export default app
