import { expect, it } from 'vitest'
import {
  balances,
  resolveExpenses,
  makeExpense,
  makeSettlement,
  parseMoney,
  simplify,
  suggestCategory,
  type ExpenseInput,
  type Group,
} from './domain'

const members = ['a', 'b', 'c'].map((id) => ({ id, name: id, userId: null }))
const input: ExpenseInput = {
  title: 'Diesel',
  category: 'fuel',
  method: 'equal',
  total: 1001,
  payers: [
    { memberId: 'a', amount: 700 },
    { memberId: 'b', amount: 301 },
  ],
  splits: members.map(({ id }) => ({ memberId: id, amount: 0 })),
}
it('parses minor units without floating-point rounding', () => {
  expect(parseMoney('10.01', 'INR')).toBe(1001)
  expect(parseMoney('123', 'JPY')).toBe(123)
  for (const value of ['-1', '0', '1.234', '1e3']) expect(() => parseMoney(value, 'USD')).toThrow()
  expect(() => parseMoney('1.5', 'JPY')).toThrow()
})
it.each([
  ['equal', [0, 0, 0], [334, 334, 333]],
  ['percentage', [5000, 3000, 2000], [501, 300, 200]],
  ['shares', [1, 2, 1], [250, 501, 250]],
  ['exact', [100, 201, 700], [100, 201, 700]],
] as const)('allocates %s without losing money', (method, weights, expected) => {
  const splits = input.splits.map((row, i) => ({ ...row, amount: weights[i] }))
  const result = makeExpense({ ...input, method, splits }, members)
  expect(result.splits.map((row) => row.amount)).toEqual(expected)
})
it('rejects duplicate, foreign, unbalanced and empty allocations', () => {
  for (const invalid of [
    { payers: input.payers.slice(1) },
    { splits: [] },
    { splits: [input.splits[0], input.splits[0]] },
    { splits: [{ memberId: 'outside', amount: 1 }] },
    { method: 'percentage' },
    { method: 'exact' },
    { method: 'shares' },
  ])
    expect(() => makeExpense({ ...input, ...invalid } as ExpenseInput, members)).toThrow()
})
it('clears multi-payer balances with simplified payments', () => {
  const group: Group = {
    id: 'g',
    name: 'Trip',
    currency: 'INR',
    theme: 'travel',
    ownerId: 'a',
    members,
    expenses: [makeExpense(input, members)],
    settlements: [],
  }
  expect([...balances(group).values()]).toEqual([366, -33, -333])
  const payments = simplify(group)
  expect(payments).toHaveLength(2)
  for (const payment of payments) group.settlements.push(makeSettlement(payment, group))
  expect([...balances(group).values()]).toEqual([0, 0, 0])
  expect(simplify(group)).toEqual([])
  expect(() => makeSettlement({ from: 'a', to: 'a', amount: 2 }, group)).toThrow()
})
it('categorizes common expenses', () => {
  expect(suggestCategory('Diesel')).toBe('fuel')
  expect(suggestCategory('Mall shopping')).toBe('shopping')
  expect(suggestCategory('Dinner')).toBe('food')
})

it('only expands whole-group equal expenses when a new member joins', () => {
  const fixed = makeExpense({ ...input, wholeGroup: false }, members)
  const shares = makeExpense(
    { ...input, method: 'shares', splits: input.splits.map((row, i) => ({ ...row, amount: i + 1 })) },
    members,
  )
  const group: Group = {
    id: 'g',
    name: 'Test',
    currency: 'INR',
    theme: 'home',
    ownerId: 'a',
    members: [...members, { id: 'd', name: 'D', userId: null }],
    expenses: [makeExpense(input, members), fixed, shares],
    settlements: [],
  }
  resolveExpenses(group)
  expect(group.expenses[0].splits.map((row) => row.amount)).toEqual([251, 250, 250, 250])
  expect(fixed.splits).toHaveLength(3)
  expect(shares.weights?.map((row) => row.amount)).toEqual([1, 2, 3])
  expect([...balances(group).values()].reduce((a, b) => a + b)).toBe(0)
})

it('deleting an expense removes its debt and retains actual payments', () => {
  const expense = makeExpense(input, members)
  const group: Group = {
    id: 'g',
    name: 'Trip',
    currency: 'INR',
    theme: 'travel',
    ownerId: 'a',
    members,
    expenses: [expense],
    settlements: [],
  }
  expect(simplify(group)).toHaveLength(2)
  expense.deletedAt = new Date().toISOString()
  expect(simplify(group)).toEqual([])
  expect([...balances(group).values()]).toEqual([0, 0, 0])
  group.settlements.push(makeSettlement({ from: 'c', to: 'a', amount: 50 }, group))
  expect(simplify(group)).toEqual([{ from: 'a', to: 'c', amount: 50 }])
})
