import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import type { Allocation, Category, Currency, Method, Theme } from '../src/domain'

export const user = sqliteTable('user', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull(),
  image: text(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
})
export const session = sqliteTable(
  'session',
  {
    id: text().primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text().notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('session_user').on(t.userId)],
)
export const account = sqliteTable(
  'account',
  {
    id: text().primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text(),
    password: text(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('account_user').on(t.userId), uniqueIndex('account_provider').on(t.providerId, t.accountId)],
)
export const verification = sqliteTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('verification_identifier').on(t.identifier)],
)

export const groups = sqliteTable('groups', {
  id: text().primaryKey(),
  name: text().notNull(),
  currency: text().$type<Currency>().notNull(),
  theme: text().$type<Theme>().notNull(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => user.id),
})
export const friends = sqliteTable(
  'friends',
  {
    id: text().primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id),
    name: text().notNull(),
    userId: text('user_id').references(() => user.id),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('friends_owner').on(t.ownerId), uniqueIndex('friends_account').on(t.ownerId, t.userId)],
)
export const members = sqliteTable(
  'members',
  {
    id: text().primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id),
    name: text().notNull(),
    userId: text('user_id').references(() => user.id),
    friendId: text('friend_id').references(() => friends.id),
  },
  (t) => [
    uniqueIndex('members_account').on(t.groupId, t.userId),
    uniqueIndex('members_friend').on(t.groupId, t.friendId),
    index('members_user').on(t.userId),
  ],
)
export const expenses = sqliteTable(
  'expenses',
  {
    id: text().primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id),
    title: text().notNull(),
    total: integer().notNull(),
    category: text().$type<Category>().notNull(),
    method: text().$type<Method>().notNull(),
    payers: text({ mode: 'json' }).$type<Allocation[]>().notNull(),
    wholeGroup: integer('whole_group', { mode: 'boolean' }).notNull().default(false),
    weights: text({ mode: 'json' }).$type<Allocation[]>(),
    changedAt: text('changed_at'),
    changedBy: text('changed_by'),
    deletedAt: text('deleted_at'),
    revision: integer().notNull().default(0),
    splits: text({ mode: 'json' }).$type<Allocation[]>().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('expenses_group_date').on(t.groupId, t.createdAt)],
)
export const settlements = sqliteTable(
  'settlements',
  {
    id: text().primaryKey(),
    groupId: text('group_id')
      .notNull()
      .references(() => groups.id),
    from: text('from_member')
      .notNull()
      .references(() => members.id),
    to: text('to_member')
      .notNull()
      .references(() => members.id),
    amount: integer().notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('settlements_group_date').on(t.groupId, t.createdAt)],
)
export const invites = sqliteTable('invites', {
  token: text().primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => groups.id),
  expiresAt: integer('expires_at').notNull(),
  memberId: text('member_id').references(() => members.id),
})
