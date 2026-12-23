import { Choice } from './ui/choice'
import { Label } from './ui/label'
import { Input } from './ui/input'
import { Avatar as AvatarRoot, AvatarFallback } from './ui/avatar'
import { Button } from './ui/button'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './ui/table'
import { Scene } from './scenes'
import {
  CircleHelp,
  Coffee,
  Fuel,
  House,
  Plane,
  ShoppingBag,
  Ticket,
  Utensils,
  Wallet,
  Mountain,
  Users,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCcw,
} from 'lucide-react'
import {
  balances,
  formatMoney,
  type Category,
  type Group,
  type Member,
  type Theme,
  type Viewer,
} from '../domain'

export const themeMetadata = {
  travel: { label: 'Trip', Icon: Mountain },
  home: { label: 'Home', Icon: House },
  food: { label: 'Friends', Icon: Coffee },
  other: { label: 'Other', Icon: Wallet },
} satisfies Record<Theme, { label: string; Icon: typeof Wallet }>

export const categoryIcons = {
  food: Utensils,
  fuel: Fuel,
  shopping: ShoppingBag,
  travel: Plane,
  home: House,
  entertainment: Ticket,
  other: CircleHelp,
} satisfies Record<Category, typeof Wallet>

export function Avatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <AvatarRoot className={'avatar avatar-' + (index % 4)} title={name}>
      <AvatarFallback>
        {name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word[0]?.toUpperCase())
          .join('')}
      </AvatarFallback>
    </AvatarRoot>
  )
}

export function Avatars({ people }: { people: Member[] }) {
  return (
    <span className="avatar-stack">
      {people.slice(0, 4).map((person, index) => (
        <Avatar key={person.id} name={person.name} index={index} />
      ))}
      {people.length > 4 && (
        <AvatarRoot className="avatar avatar-0">
          <AvatarFallback>+{people.length - 4}</AvatarFallback>
        </AvatarRoot>
      )}
    </span>
  )
}

export function GroupCover({ theme }: { theme: Theme }) {
  const { Icon } = themeMetadata[theme]
  return (
    <div className={'group-cover cover-' + theme}>
      <span className="cover-icon">
        <Icon size={19} />
      </span>
      <Scene theme={theme} />
    </div>
  )
}

export function GroupBalance({ group, viewer }: { group: Group; viewer: Viewer }) {
  const member = group.members.find((person) => person.userId === viewer.id)
  const amount = member ? (balances(group).get(member.id) ?? 0) : 0
  return (
    <span className={amount < 0 ? 'negative' : amount > 0 ? 'positive' : 'muted'}>
      {amount > 0 ? 'You get ' : amount < 0 ? 'You owe ' : ''}
      {amount ? formatMoney(Math.abs(amount), group.currency) : 'Settled up'}
    </span>
  )
}

export function Summary({
  groups,
  viewer,
  currency,
}: {
  groups: Group[]
  viewer: Viewer
  currency: Group['currency']
}) {
  let owed = 0
  let owes = 0
  for (const group of groups.filter((item) => item.currency === currency)) {
    const member = group.members.find((person) => person.userId === viewer.id)
    if (!member) continue
    const amount = balances(group).get(member.id) ?? 0
    owed += Math.max(amount, 0)
    owes += Math.max(-amount, 0)
  }
  return (
    <div className="summary-grid">
      <div className="summary-card summary-main">
        <span className="summary-icon">
          <Wallet size={19} />
        </span>
        <div>
          <span>Net balance</span>
          <strong>{formatMoney(owed - owes, currency)}</strong>
        </div>
        <small>{currency}</small>
      </div>
      <div className="summary-card">
        <span className="summary-icon income">
          <ArrowDownLeft size={21} />
        </span>
        <div>
          <span>You are owed</span>
          <strong className="positive">{formatMoney(owed, currency)}</strong>
        </div>
      </div>
      <div className="summary-card">
        <span className="summary-icon outgoing">
          <ArrowUpRight size={21} />
        </span>
        <div>
          <span>You owe</span>
          <strong className="negative">{formatMoney(owes, currency)}</strong>
        </div>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { ChevronDown, Pencil, Search, History, Trash2 } from 'lucide-react'
import type { Panel } from './forms'
import type { Allocation, Expense, Settlement } from '../domain'

function amountFor(rows: Allocation[], id: string) {
  return rows.find((row) => row.memberId === id)?.amount ?? 0
}

function entryDate(item: Expense | Settlement) {
  return 'title' in item ? (item.deletedAt ?? item.createdAt) : item.createdAt
}

type Entry = { group: Group; item: Expense | Settlement }
function LedgerRow({
  entry: { group, item },
  viewer,
  open,
}: {
  entry: Entry
  viewer: Viewer
  open: (panel: Panel) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const money = (value: number) => formatMoney(value, group.currency)
  const me = group.members.find((member) => member.userId === viewer.id)!.id
  const name = (id: string) =>
    id === me ? 'You' : (group.members.find((member) => member.id === id)?.name ?? 'Member')
  const date = new Date(entryDate(item))
  const stamp = (
    <time dateTime={entryDate(item)}>
      {date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
    </time>
  )
  if ('from' in item)
    return (
      <article className="ledger-row payment-entry">
        <span className="activity-icon activity-settlement">
          <RefreshCcw size={18} />
        </span>
        <div>
          <strong>
            {name(item.from)} paid {item.to === me ? 'you' : name(item.to)}
          </strong>
          <small>
            {group.name} · Settlement · {stamp}
          </small>
        </div>
        <strong>{money(item.amount)}</strong>
      </article>
    )
  if (item.deletedAt)
    return (
      <article className="ledger-row payment-entry">
        <span className="activity-icon negative">
          <Trash2 size={18} />
        </span>
        <div>
          <strong>
            {item.title} · {money(item.total)}
          </strong>
          <small>
            {group.name} · Deleted by {item.changedBy} · {stamp}
          </small>
        </div>
        <Button
          variant="plain"
          className="text-link"
          onClick={() => open({ type: 'history', groupId: group.id, expense: item })}
        >
          <History size={16} /> History
        </Button>
      </article>
    )
  const paid = amountFor(item.payers, me)
  const share = amountFor(item.splits, me)
  const net = paid - share
  const included = item.splits.some((row) => row.memberId === me)
  const payers = item.payers.map((row) => name(row.memberId)).join(', ')
  const Icon = categoryIcons[item.category]
  const members = group.members.filter((member) =>
    [...item.payers, ...item.splits].some((row) => row.memberId === member.id),
  )
  const method = {
    equal: item.wholeGroup ? 'Equal · includes future members' : 'Equal · selected members',
    percentage: 'Percentage',
    shares: 'Shares',
    exact: 'Exact amounts',
  }[item.method]
  return (
    <article className="ledger-entry">
      <div className="ledger-row">
        <Button
          variant="plain"
          className="entry-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <span className={'activity-icon activity-' + item.category}>
            <Icon size={19} />
          </span>
          <span className="entry-copy">
            <small>
              {stamp} · {group.name}
              {item.revision ? ' · Edited' : ''}
            </small>
            <strong>{item.title}</strong>
            <span>
              {payers} paid {money(item.total)}
            </span>
            <small>
              {item.splits.length} {item.splits.length === 1 ? 'person' : 'people'} · {item.method}
              {item.wholeGroup ? ' · Everyone' : ''}
            </small>
          </span>
          <span className="entry-result">
            <span className={net > 0 ? 'positive' : net < 0 ? 'negative' : 'muted'}>
              {net > 0 ? 'You lent' : net < 0 ? 'You borrowed' : included ? 'Your net' : 'Not involved'}
              {(included || paid > 0) && <strong>{money(Math.abs(net))}</strong>}
            </span>
            {included && <small>Your share {money(share)}</small>}
          </span>
          <ChevronDown size={16} className="expand-icon" />
        </Button>
        <Button
          variant="plain"
          className="edit-entry"
          aria-label={'Edit ' + item.title}
          title="Edit expense"
          onClick={() => open({ type: 'expense', groupId: group.id, expense: item })}
        >
          <Pencil size={16} />
        </Button>
      </div>
      {expanded && (
        <div className="entry-details">
          {item.method === 'equal' && !item.wholeGroup && item.splits.length < group.members.length && (
            <Button
              variant="plain"
              className="text-link mb-3"
              onClick={() =>
                open({ type: 'expense', groupId: group.id, expense: { ...item, wholeGroup: true } })
              }
            >
              Include everyone · Review new shares
            </Button>
          )}
          <p>
            {date.toLocaleDateString('en-GB', { dateStyle: 'medium' })} · {item.category} · {method}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Paid</TableHead>
                <TableHead>Share</TableHead>
                <TableHead>Net</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map(({ id }) => {
                const contribution = amountFor(item.payers, id)
                const cost = amountFor(item.splits, id)
                const difference = contribution - cost
                const weight = item.weights?.find((row) => row.memberId === id)
                return (
                  <TableRow key={id}>
                    <TableCell>
                      {name(id)}
                      {weight && (
                        <small>
                          {item.method === 'percentage'
                            ? weight.amount / 100 + '%'
                            : weight.amount + ' shares'}
                        </small>
                      )}
                    </TableCell>
                    <TableCell>{money(contribution)}</TableCell>
                    <TableCell>{money(cost)}</TableCell>
                    <TableCell className={difference < 0 ? 'negative' : difference > 0 ? 'positive' : ''}>
                      {difference > 0 ? '+' : ''}
                      {money(difference)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <div className="expense-actions">
            <Button
              variant="plain"
              onClick={() => open({ type: 'history', groupId: group.id, expense: item })}
            >
              <History size={16} /> Edit history
            </Button>
            <Button
              variant="plain"
              className="negative"
              onClick={() => open({ type: 'delete', groupId: group.id, expense: item })}
            >
              <Trash2 size={16} /> Delete expense
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

export function Activity({
  groups,
  limit,
  viewer,
  open,
}: {
  groups: Group[]
  limit?: number
  viewer: Viewer
  open: (panel: Panel) => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const entries = groups
    .flatMap((group) => [...group.expenses, ...group.settlements].map((item) => ({ group, item })))
    .sort((a, b) => entryDate(b.item).localeCompare(entryDate(a.item)))
  const filtered = entries
    .filter(({ group, item }) => {
      const expense = 'title' in item
      if (Boolean(expense && item.deletedAt) !== (filter === 'deleted')) return false
      if ((filter === 'expenses' && !expense) || (filter === 'payments' && expense)) return false
      const ids = expense ? [...item.payers, ...item.splits].map((row) => row.memberId) : [item.from, item.to]
      const people = group.members.filter((member) => ids.includes(member.id))
      if (filter === 'mine' && !people.some((member) => member.userId === viewer.id)) return false
      return [
        group.name,
        expense ? item.title : 'Settlement',
        expense ? item.category : '',
        ...people.map((member) => member.name),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    })
    .slice(0, limit)
  return (
    <>
      {!limit && entries.length > 0 && (
        <div className="ledger-tools">
          <Label>
            <Search size={16} />
            <Input
              type="search"
              placeholder="Search expenses, people, groups"
              aria-label="Search expenses"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </Label>
          <Choice
            label="Filter activity"
            value={filter}
            onValueChange={setFilter}
            items={[
              { value: 'all', label: 'All activity' },
              { value: 'expenses', label: 'Expenses' },
              { value: 'payments', label: 'Payments' },
              { value: 'mine', label: 'Involving me' },
              { value: 'deleted', label: 'Deleted' },
            ]}
          />
        </div>
      )}
      <div className="activity-list">
        {filtered.length ? (
          filtered.map((entry, index) => {
            const month = (date: string) =>
              new Date(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
            const heading = month(entryDate(entry.item))
            return (
              <div key={entry.item.id} className="ledger-block">
                {!limit && (!index || month(entryDate(filtered[index - 1].item)) !== heading) && (
                  <h3>{heading}</h3>
                )}
                <LedgerRow entry={entry} viewer={viewer} open={open} />
              </div>
            )
          })
        ) : (
          <div className="empty-inline">
            <Users size={20} />
            {entries.length ? 'No matching activity.' : 'Expenses and payments will appear here.'}
          </div>
        )}
      </div>
    </>
  )
}
