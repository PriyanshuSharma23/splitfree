import { afterEach, expect, it, vi } from 'vitest'
import { readDemo, writeDemo } from './data'

afterEach(() => vi.unstubAllGlobals())

it('loads and saves the demo when the browser does not expose randomUUID', async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  })
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })

  const group = readDemo().groups[0]
  expect(group.expenses.length).toBeGreaterThan(0)
  const { id } = await writeDemo('/groups', { name: 'Weekend', theme: 'travel', currency: 'INR' })
  expect(readDemo().groups[0]).toMatchObject({ id, name: 'Weekend' })

  const [payer, guest] = group.members
  const path = '/groups/' + group.id
  await writeDemo(path + '/expenses', {
    title: 'Lunch',
    total: 1200,
    category: 'food',
    method: 'equal',
    payers: [{ memberId: payer.id, amount: 1200 }],
    splits: [{ memberId: payer.id, amount: 0 }, { memberId: guest.id, amount: 0 }],
  })
  await writeDemo(path + '/settlements', { from: guest.id, to: payer.id, amount: 600 })
  const saved = readDemo().groups.find((item) => item.id === group.id)
  expect(saved?.expenses[0]).toMatchObject({ title: 'Lunch', total: 1200 })
  expect(saved?.settlements[0]).toMatchObject({ amount: 600 })
})
