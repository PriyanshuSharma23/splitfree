import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const origin = 'http://localhost:5173'
function browser() {
  let cookie = ''
  return async (path, data, expected = 200) => {
    const response = await fetch(origin + '/api' + path, {
      headers: { origin, cookie, 'content-type': 'application/json' },
      method: data ? 'POST' : 'GET',
      body: JSON.stringify(data),
    })
    const updated = response.headers.getSetCookie().find((item) => item.includes('session_token='))
    if (updated) cookie = updated.split(';')[0]
    const result = await response.json()
    assert.equal(response.status, expected, path + ' ' + (result.error ?? result.message ?? response.status))
    return result
  }
}
const owner = browser()
const guest = browser()
await owner('/dashboard', undefined, 401)
await owner('/admin/stats', undefined, 401)
for (const [name, client] of [
  ['Owner', owner],
  ['Guest', guest],
]) {
  await client('/auth/sign-up/email', { name, email: randomUUID() + '@example.com', password: randomUUID() })
}
await owner('/admin/stats', undefined, 403)
const { id } = await owner('/groups', { name: 'Test trip', theme: 'travel', currency: 'INR' }, 201)
const group = '/groups/' + id
await guest(group + '/guests', { name: 'Unauthorized' }, 404)
const friend = await owner('/friends', { name: 'Guest' }, 201)
const person = await owner(group + '/guests', { name: 'Guest', friendId: friend.id }, 201)
const self = (await owner('/dashboard')).groups[0].members.find((member) => member.userId)
const expense = {
  title: 'Fuel',
  category: 'fuel',
  total: 101,
  method: 'equal',
  payers: [{ memberId: self.id, amount: 101 }],
  splits: [self.id, person.id].map((memberId) => ({ memberId, amount: 0 })),
}
await owner(group + '/expenses', { ...expense, payers: [{ memberId: person.id, amount: 101 }] }, 403)
await owner(
  group + '/expenses',
  {
    ...expense,
    payers: [
      { memberId: person.id, amount: 51 },
      { memberId: self.id, amount: 50 },
    ],
  },
  403,
)
const created = await owner(group + '/expenses', expense, 201)
const editPath = group + '/expenses/' + created.id
await guest(editPath, expense, 404)
const invite = await owner(group + '/invites', { friendId: person.id }, 201)
await guest(editPath + '/history', undefined, 404)
await guest(editPath + '/delete', { revision: 0 }, 404)
await guest('/invites/accept', invite)
await guest('/invites/accept', invite)
const shared = (await guest('/dashboard')).groups[0]
assert.equal(shared.members.length, 2)
assert.equal(shared.expenses.length, 1)
await guest(group + '/invites', {}, 403)
await guest(
  group + '/settlements',
  { from: person.id, to: self.id, amount: shared.expenses[0].splits[1].amount },
  201,
)
assert.equal((await owner('/dashboard')).groups[0].settlements.length, 1)
await owner(group + '/guests', { name: 'New guest' }, 201)
const expanded = (await guest('/dashboard')).groups[0].expenses[0]
assert.equal(expanded.splits.length, 3)
assert.equal(
  expanded.splits.reduce((sum, row) => sum + row.amount, 0),
  101,
)
const edited = {
  ...expense,
  title: 'Journey',
  total: 200,
  payers: [{ memberId: self.id, amount: 200 }],
  wholeGroup: false,
  revision: 0,
}
await guest(editPath, { ...edited, payers: [{ memberId: person.id, amount: edited.total }] }, 403)
await guest(editPath, edited)
await owner(editPath, edited, 409)
const updated = (await owner('/dashboard')).groups[0]
assert.equal(updated.expenses.length, 1)
assert.equal(updated.expenses[0].createdAt, expanded.createdAt)
assert.equal(updated.expenses[0].title, 'Journey')
assert.deepEqual(
  updated.expenses[0].splits.map((row) => row.amount),
  [100, 100],
)
assert.equal(updated.settlements.length, 1)
await owner(editPath + '/delete', { revision: 0 }, 409)
await owner(editPath + '/delete', { revision: 1 })
await guest(editPath + '/delete', { revision: 1 }, 409)
await guest(editPath, { ...edited, revision: 2 }, 409)
const versions = await guest(editPath + '/history')
assert.deepEqual(
  versions.map((row) => row.changedBy),
  ['Owner', 'Guest', 'Owner'],
)
assert.deepEqual(
  versions.map((row) => row.total),
  [200, 200, 101],
)
assert.ok(versions[0].deletedAt)
assert.equal(versions[2].title, 'Fuel')
const afterDelete = (await guest('/dashboard')).groups[0]
assert.ok(afterDelete.expenses[0].deletedAt)
assert.equal(afterDelete.settlements.length, 1)
await guest('/auth/sign-out', {})
await guest('/dashboard', undefined, 401)
console.log('Local account, access, friends, guest claim, expense, settlement and logout checks passed.')
