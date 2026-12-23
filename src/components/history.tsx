import { useQuery } from '@tanstack/react-query'
import { api, demoViewer, readDemo } from '../data'
import { formatMoney, type Group, type Expense, type Allocation } from '../domain'
import { Modal } from './ui/dialog'

function fields(group: Group, expense: Expense) {
  const money = (amount: number) => formatMoney(amount, group.currency)
  const people = (rows: Allocation[], weights = false) =>
    rows
      .map(({ memberId, amount }) => {
        const member = group.members.find((person) => person.id === memberId)
        const weight = weights && expense.weights?.find((row) => row.memberId === memberId)
        const extra = weight
          ? expense.method === 'percentage'
            ? ' (' + weight.amount / 100 + '%)'
            : ' (' + weight.amount + ' shares)'
          : ''
        return (member?.name ?? 'Member') + ' ' + money(amount) + extra
      })
      .join(', ')
  return {
    Description: expense.title,
    Total: money(expense.total),
    Category: expense.category,
    'Paid by': people(expense.payers),
    Method: expense.wholeGroup ? 'Equal with future members' : expense.method,
    Shares: people(expense.splits, true),
  }
}

export function ExpenseHistory({
  group,
  expense,
  viewerId,
  close,
}: {
  group: Group
  expense: Expense
  viewerId: string
  close: () => void
}) {
  const history = useQuery({
    queryKey: ['history', viewerId, group.id, expense.id, expense.revision],
    queryFn: async () =>
      viewerId === demoViewer.id
        ? [expense, ...(readDemo().versions?.[expense.id] ?? [])]
        : api<Expense[]>('/groups/' + group.id + '/expenses/' + expense.id + '/history'),
    networkMode: 'always',
  })
  return (
    <Modal title="Edit history" description={expense.title + ' · ' + group.name} onClose={close}>
      {history.isPending && <p>Loading history…</p>}
      {history.error && <p role="alert">{history.error.message}</p>}
      {history.data?.map((version, index, versions) => {
        const previous = versions[index + 1]
        const before = previous && fields(group, previous)
        const after = fields(group, version)
        const changes = Object.keys(after).filter(
          (key) => !before || before[key as keyof typeof after] !== after[key as keyof typeof after],
        ) as (keyof typeof after)[]
        const action = version.deletedAt
          ? 'Deleted'
          : previous
            ? 'Edited'
            : version.changedAt
              ? 'Created'
              : 'Earliest saved version'
        const at = version.changedAt ?? (!version.revision ? version.createdAt : null)
        return (
          <section className="version" key={version.revision ?? 0}>
            <strong>
              {action}
              {version.changedBy ? ' by ' + version.changedBy : ''}
            </strong>
            {at && (
              <time dateTime={at}>
                {new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </time>
            )}
            {!version.changedAt && <p>Earlier edit details were unavailable when history tracking began.</p>}
            {version.deletedAt ? (
              <p>Removed {after.Total} from group balances.</p>
            ) : (
              <>
                {!changes.length && <p>Saved without changing the amounts or details.</p>}
                {changes.map((key) => (
                  <div key={key}>
                    <small>{key}</small>
                    {before && <del>{before[key]}</del>}
                    <span>{after[key]}</span>
                  </div>
                ))}
              </>
            )}
          </section>
        )
      })}
    </Modal>
  )
}
