import { createAuthClient } from 'better-auth/react'
import { v4 as uuid } from 'uuid'
import {
  friendInput,
  groupInput,
  guestInput,
  makeExpense,
  resolveExpenses,
  makeSettlement,
  type Dashboard,
  type Group,
  type Expense,
} from './domain'

export const authClient = createAuthClient()
export const demoViewer = { id: 'demo', name: 'Priyanshu Singh' }
const storageKey = 'splitfree-demo-v1'

const people = {
  demo: { name: 'Priyanshu Singh', userId: 'demo' },
  ananya: { name: 'Ananya Mehta', userId: null },
  rohan: { name: 'Rohan Kapoor', userId: null },
  neha: { name: 'Neha Patel', userId: null },
}

function makeGroup(id: string, name: string, theme: Group['theme'], keys: (keyof typeof people)[]): Group {
  return {
    id,
    name,
    theme,
    currency: 'INR',
    ownerId: demoViewer.id,
    expenses: [],
    settlements: [],
    members: keys.map((key) => ({ id: key, ...people[key] })),
  }
}

function seedExpense(
  group: Group,
  id: string,
  title: string,
  category: Expense['category'],
  total: number,
  by: string,
  daysAgo: number,
) {
  const date = new Date()
  date.setDate(date.getDate() - daysAgo)
  const expense = makeExpense(
    {
      title,
      total,
      category,
      method: 'equal',
      payers: [{ memberId: by, amount: total }],
      splits: group.members.map((member) => ({ memberId: member.id, amount: 0 })),
    },
    group.members,
  )
  group.expenses.push({ ...expense, id, createdAt: date.toISOString() })
}

function initialDemo(): Dashboard {
  const trip = makeGroup('goa', 'Goa Getaway', 'travel', ['demo', 'ananya', 'rohan', 'neha'])
  const flat = makeGroup('flat', 'Apartment 402', 'home', ['demo', 'ananya', 'rohan'])
  const weekend = makeGroup('weekend', 'Weekend Crew', 'food', ['demo', 'neha', 'rohan', 'ananya'])
  seedExpense(trip, 'resort', 'Beachside resort', 'travel', 600000, 'demo', 1)
  seedExpense(trip, 'fuel', 'Fuel for the road trip', 'fuel', 240000, 'rohan', 3)
  seedExpense(flat, 'groceries', 'Weekly groceries', 'food', 168000, 'ananya', 2)
  seedExpense(flat, 'wifi', 'Monthly Wi-Fi', 'home', 120000, 'demo', 5)
  seedExpense(weekend, 'pizza', 'Friday night pizza', 'food', 192000, 'neha', 4)
  return {
    groups: [trip, flat, weekend],
    friends: Object.entries(people)
      .filter(([id]) => id !== 'demo')
      .map(([id, person]) => ({
        ...person,
        id,
        createdAt: new Date().toISOString(),
      })),
  }
}

export async function api<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(
    '/api' + path,
    data === undefined
      ? undefined
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  )
  const result = await response.json().catch(() => null)
  if (!response.ok || !result)
    throw new Error(
      (result as { error?: string } | null)?.error ??
        'Could not reach SplitFree. Try again when you’re online.',
    )
  return result as T
}

type DemoDashboard = Dashboard & { versions?: Record<string, Expense[]> }

export function readDemo(): DemoDashboard {
  const stored = localStorage.getItem(storageKey)
  const dashboard: DemoDashboard = stored ? JSON.parse(stored) : initialDemo()
  dashboard.groups.forEach(resolveExpenses)
  return dashboard
}

export async function writeDemo(path: string, data: unknown): Promise<{ id?: string; token?: string }> {
  const dashboard = readDemo()
  const id = uuid()
  const createdAt = new Date().toISOString()
  if (path === '/groups') {
    dashboard.groups.unshift({
      ...groupInput.parse(data),
      id,
      ownerId: demoViewer.id,
      expenses: [],
      settlements: [],
      members: [{ ...demoViewer, userId: demoViewer.id }],
    })
  } else if (path === '/friends') {
    dashboard.friends.push({ ...friendInput.parse(data), id, createdAt, userId: null })
  } else {
    const [, , groupId, action, expenseId, operation] = path.split('/')
    const group = dashboard.groups.find((item) => item.id === groupId)
    if (!group) throw new Error('Group not found.')
    if (action === 'expenses') {
      const input = data as Parameters<typeof makeExpense>[0]
      const change = { changedAt: createdAt, changedBy: demoViewer.name }
      const next = operation === 'delete' ? null : { ...makeExpense(input, group.members), ...change }
      if (!expenseId && next) group.expenses.unshift(next)
      else {
        const previous = group.expenses.find((item) => item.id === expenseId)
        if (!previous || previous.deletedAt || (previous.revision ?? 0) !== (input.revision ?? 0))
          throw new Error('Refresh and reopen this expense.')
        dashboard.versions ??= {}
        const versions = (dashboard.versions[expenseId] ??= [])
        versions.unshift({ ...previous })
        Object.assign(previous, next ?? { ...change, deletedAt: createdAt }, {
          id: expenseId,
          createdAt: previous.createdAt,
          revision: (previous.revision ?? 0) + 1,
        })
      }
    } else if (action === 'settlements')
      group.settlements.unshift(makeSettlement(data as Parameters<typeof makeSettlement>[0], group))
    else if (action === 'guests') {
      const guest = guestInput.parse(data)
      if (guest.friendId && group.members.some((member) => member.id === guest.friendId))
        throw new Error('That friend is already in this group.')
      group.members.push({ id: guest.friendId ?? id, name: guest.name, userId: null })
    } else throw new Error('Sign in to share an invite link.')
  }
  localStorage.setItem(storageKey, JSON.stringify(dashboard))
  return { id }
}
