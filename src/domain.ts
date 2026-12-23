import { z } from 'zod'
import { v4 as uuid } from 'uuid'

export const currencies = ['INR', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY'] as const
export type Currency = (typeof currencies)[number]
export const themes = ['travel', 'home', 'food', 'other'] as const
export type Theme = (typeof themes)[number]
export const categories = ['food', 'fuel', 'shopping', 'travel', 'home', 'entertainment', 'other'] as const
export type Category = (typeof categories)[number]
export const methods = ['equal', 'exact', 'percentage', 'shares'] as const
export type Method = (typeof methods)[number]
export type Member = { id: string; name: string; userId: string | null }
export type Allocation = { memberId: string; amount: number }
export type Expense = {
  id: string
  title: string
  total: number
  category: Category
  method: Method
  payers: Allocation[]
  wholeGroup?: boolean
  weights?: Allocation[] | null
  revision?: number
  changedAt?: string | null
  changedBy?: string | null
  deletedAt?: string | null
  splits: Allocation[]
  createdAt: string
}
export type Settlement = { id: string; from: string; to: string; amount: number; createdAt: string }
export type Group = {
  id: string
  name: string
  currency: Currency
  theme: Theme
  members: Member[]
  expenses: Expense[]
  settlements: Settlement[]
  ownerId: string
}
export type Friend = { id: string; name: string; createdAt: string; userId: string | null }
export type Viewer = { id: string; name: string }
export type AdminStats = {
  users: number
  signups7Days: number
  signups30Days: number
  groups: number
  expenses: number
  settlements: number
  checkedAt: string
}
export type Dashboard = { groups: Group[]; friends: Friend[] }
export type Transfer = Omit<Settlement, 'id' | 'createdAt'>

const id = z.string().min(1).max(100)
const name = z.string().trim().min(1, 'Enter a name').max(80)
const entryAmount = z.number().int().min(0).max(1_000_000_000)
const positiveAmount = entryAmount.min(1)
const entries = z
  .array(z.object({ memberId: id, amount: entryAmount }))
  .min(1, 'Select at least one person.')
  .max(50, 'Select up to 50 people.')
export const groupInput = z.object({ name, currency: z.enum(currencies), theme: z.enum(themes) })
export const guestInput = z.object({ name, friendId: id.optional() })
export const friendInput = z.object({ name })
export const expenseInput = z.object({
  title: name,
  total: positiveAmount,
  category: z.enum(categories),
  method: z.enum(methods),
  payers: entries,
  wholeGroup: z.boolean().optional(),
  revision: z.number().int().nonnegative().optional(),
  splits: entries,
})
export const settlementInput = z.object({ from: id, to: id, amount: positiveAmount })
export const inviteInput = z.object({ token: z.string().uuid() })
export type ExpenseInput = z.infer<typeof expenseInput>

export function minorDigits(currency: Currency) {
  return currency === 'JPY' ? 0 : 2
}

export function parseMoney(value: string, currency: Currency): number {
  const digits = minorDigits(currency)
  const pattern = digits ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/
  if (!pattern.test(value)) throw new Error('Enter an amount with the correct number of decimal places.')
  const [whole, fraction = ''] = value.split('.')
  return positiveAmount.parse(Number(whole) * 10 ** digits + Number(fraction.padEnd(digits, '0')))
}

export function formatMoney(cents: number, currency: Currency) {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
    style: 'currency',
    currency,
    maximumFractionDigits: minorDigits(currency),
  }).format(cents / 10 ** minorDigits(currency))
}

export function suggestCategory(title: string): Category {
  const rules: [Category, RegExp][] = [
    ['fuel', /\b(fuel|petrol|diesel|gas|gasoline|refuel)\b/i],
    [
      'food',
      /\b(dinner|lunch|breakfast|food|cafe|coffee|restaurant|pizza|groceries|dining|brunch|takeout)\b/i,
    ],
    ['shopping', /\b(shopping|clothes|gift|amazon|mall)\b/i],
    ['travel', /\b(flight|hotel|cab|taxi|train|airbnb|uber|parking|toll|bus|resort)\b/i],
    ['home', /\b(rent|internet|utilities|electricity|water|cleaning|wifi|wi-fi)\b/i],
    ['entertainment', /\b(movie|cinema|concert|games|tickets|netflix)\b/i],
  ]
  return rules.find(([, rule]) => rule.test(title))?.[0] ?? 'other'
}

function totalOf(allocations: Allocation[]) {
  return allocations.reduce((sum, item) => sum + item.amount, 0)
}

export function allocate(total: number, weights: Allocation[]): Allocation[] {
  const sum = BigInt(totalOf(weights))
  if (sum <= 0n) throw new Error('Enter a positive split weight.')
  const rows = weights.map(({ memberId, amount }) => {
    const product = BigInt(total) * BigInt(amount)
    return { memberId, amount: Number(product / sum), remainder: product % sum }
  })
  const byRemainder = [...rows].sort((a, b) => {
    if (a.remainder === b.remainder) return a.memberId < b.memberId ? -1 : 1
    return a.remainder > b.remainder ? -1 : 1
  })
  const unassigned = total - totalOf(rows)
  for (const row of byRemainder.slice(0, unassigned)) row.amount++
  return rows.map(({ memberId, amount }) => ({ memberId, amount }))
}

export function makeExpense(input: ExpenseInput, members: Member[]): Expense {
  const data = expenseInput.parse(input)
  const allowed = new Set(members.map((member) => member.id))
  for (const entries of [data.payers, data.splits]) {
    const ids = entries.map((entry) => entry.memberId)
    if (ids.some((memberId) => !allowed.has(memberId)) || new Set(ids).size !== ids.length) {
      throw new Error('Choose distinct people from this group.')
    }
  }
  if (data.payers.some((entry) => !entry.amount) || totalOf(data.payers) !== data.total) {
    throw new Error('Payer amounts must add up to the expense total.')
  }
  if (data.method === 'exact' && totalOf(data.splits) !== data.total) {
    throw new Error('Exact splits must add up to the expense total.')
  }
  if (data.method === 'percentage' && totalOf(data.splits) !== 10_000) {
    throw new Error('Percentages must add up to 100%.')
  }
  const splits =
    data.method === 'exact'
      ? data.splits
      : allocate(
          data.total,
          data.method === 'equal' ? data.splits.map((entry) => ({ ...entry, amount: 1 })) : data.splits,
        )
  const wholeGroup = data.method === 'equal' && (data.wholeGroup ?? splits.length === members.length)
  const weights = ['percentage', 'shares'].includes(data.method) ? data.splits : null
  return {
    ...data,
    wholeGroup,
    weights,
    revision: 0,
    splits,
    id: uuid(),
    createdAt: new Date().toISOString(),
  }
}

// Membership can change through guest creation or an invite. Resolve both from the same roster.
export function resolveExpenses(group: Group) {
  for (const expense of group.expenses) {
    if (expense.deletedAt) continue
    expense.wholeGroup ??= expense.method === 'equal' && expense.splits.length === group.members.length
    if (expense.wholeGroup && expense.method === 'equal') {
      expense.splits = allocate(
        expense.total,
        group.members.map(({ id }) => ({ memberId: id, amount: 1 })),
      )
    }
  }
  return group
}

export function balances(group: Group) {
  const result = new Map(group.members.map((member) => [member.id, 0]))
  const add = (memberId: string, amount: number) => result.set(memberId, (result.get(memberId) ?? 0) + amount)
  for (const expense of group.expenses) {
    if (expense.deletedAt) continue
    expense.payers.forEach((payer) => add(payer.memberId, payer.amount))
    expense.splits.forEach((split) => add(split.memberId, -split.amount))
  }
  for (const settlement of group.settlements) {
    add(settlement.from, settlement.amount)
    add(settlement.to, -settlement.amount)
  }
  return result
}

export function simplify(group: Group): Transfer[] {
  const ordered = [...balances(group)].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
  const debtors = ordered.filter(([, amount]) => amount < 0).map(([id, amount]) => ({ id, amount: -amount }))
  const creditors = ordered
    .filter(([, amount]) => amount > 0)
    .reverse()
    .map(([id, amount]) => ({ id, amount }))
  const transfers: Transfer[] = []
  let debtorIndex = 0
  let creditorIndex = 0
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex]
    const creditor = creditors[creditorIndex]
    const amount = Math.min(debtor.amount, creditor.amount)
    transfers.push({ from: debtor.id, to: creditor.id, amount })
    debtor.amount -= amount
    creditor.amount -= amount
    if (!debtor.amount) debtorIndex++
    if (!creditor.amount) creditorIndex++
  }
  return transfers
}

export function makeSettlement(input: Transfer, group: Group): Settlement {
  const data = settlementInput.parse(input)
  const ids = new Set(group.members.map((member) => member.id))
  if (data.from === data.to || !ids.has(data.from) || !ids.has(data.to)) {
    throw new Error('Choose two different people from this group.')
  }
  return { ...data, id: uuid(), createdAt: new Date().toISOString() }
}
