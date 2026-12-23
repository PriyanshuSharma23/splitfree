import { Choice } from './ui/choice'
import { Label } from './ui/label'
import { Input } from './ui/input'
import { Checkbox } from './ui/checkbox'
import { ExpenseHistory } from './history'
import { ZodError } from 'zod'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, Clipboard, Link2, ArrowLeft, ChevronRight, Users } from 'lucide-react'
import {
  categories,
  allocate,
  type Expense,
  currencies,
  formatMoney,
  methods,
  minorDigits,
  parseMoney,
  suggestCategory,
  themes,
  type Category,
  type Dashboard,
  type Group,
  type Method,
  type Transfer,
} from '../domain'
import { authClient } from '../data'
import { Modal } from './ui/dialog'
import { Button } from './ui/button'
import { Tabs, TabsList, TabsTrigger } from './ui/tabs'
import { Avatar, themeMetadata } from './visuals'

export type Save = (path: string, data: unknown) => Promise<{ id?: string; token?: string }>
export type Panel =
  | { type: 'history' | 'delete'; groupId: string; expense: Expense }
  | { type: 'group' | 'friend' }
  | { type: 'expense'; groupId?: string; expense?: Expense }
  | { type: 'guest' | 'invite'; groupId: string; memberId?: string }
  | { type: 'settlement'; groupId: string; transfer?: Transfer }

const labels: Record<Method, string> = {
  equal: 'Equally',
  exact: 'Exact amounts',
  percentage: 'Percentages',
  shares: 'Shares',
}
function namedOptions(people: { id: string; name: string }[]) {
  return people.map(({ id, name }) => ({ value: id, label: name }))
}

function Form({
  children,
  submit,
  action,
  cancel,
}: {
  children: ReactNode
  submit: (data: FormData) => Promise<void>
  action: string
  cancel?: () => void
}) {
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (working) return
    const data = new FormData(event.currentTarget)
    setWorking(true)
    setError('')
    try {
      await submit(data)
    } catch (failure) {
      setError(
        failure instanceof ZodError
          ? failure.issues[0].message
          : failure instanceof Error
            ? failure.message
            : 'Could not save. Try again.',
      )
    } finally {
      setWorking(false)
    }
  }
  return (
    <form onSubmit={onSubmit} className="form">
      {children}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions">
        {cancel && (
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          className={action === 'Delete expense' ? 'danger-button' : ''}
          disabled={working}
        >
          {working ? 'Please wait…' : action}
        </Button>
      </div>
    </form>
  )
}

type SplitDraft = {
  method: Method
  ids: string[]
  follow: boolean
  values: Record<string, string>
}

function initialSplit(group: Group, expense?: Expense): SplitDraft {
  const legacy = expense && ['percentage', 'shares'].includes(expense.method) && !expense.weights
  const method = legacy ? 'exact' : (expense?.method ?? 'equal')
  const divisor = method === 'percentage' ? 100 : method === 'shares' ? 1 : 10 ** minorDigits(group.currency)
  const rows = expense?.weights ?? expense?.splits ?? []
  return {
    method,
    follow: expense?.wholeGroup ?? !expense,
    ids: expense?.splits.map((row) => row.memberId) ?? group.members.map((person) => person.id),
    values: Object.fromEntries(rows.map((row) => [method + row.memberId, String(row.amount / divisor)])),
  }
}

function splitPreview(group: Group, draft: SplitDraft, total: number) {
  const { method, follow, values } = draft
  const wholeGroup = method === 'equal' && follow
  const ids = wholeGroup ? group.members.map((person) => person.id) : draft.ids
  const splits = ids.map((memberId) => {
    const raw = values[method + memberId] ?? (method === 'shares' ? '1' : '')
    let amount = 0
    if (method !== 'equal' && raw && !/^0+(?:\.0{1,2})?$/.test(raw)) {
      try {
        amount =
          method === 'shares'
            ? Number(raw)
            : parseMoney(raw, method === 'percentage' ? 'USD' : group.currency)
      } catch {
        amount = NaN
      }
    }
    return { memberId, amount }
  })
  const sum = splits.reduce((acc, row) => acc + row.amount, 0)
  let error = ''
  if (!ids.length) error = 'Choose at least one person.'
  else if (ids.length > 50) error = 'Choose up to 50 people.'
  else if (splits.some((row) => !Number.isSafeInteger(row.amount) || row.amount < 0 || row.amount > 1e9))
    error = 'Enter valid non-negative amounts or whole shares.'
  else if (method === 'shares' && !sum) error = 'Enter at least one share.'
  else if (method === 'exact' || method === 'percentage') {
    const remaining = (method === 'exact' ? total : 10000) - sum
    const difference =
      method === 'exact' ? formatMoney(Math.abs(remaining), group.currency) : Math.abs(remaining) / 100 + '%'
    if (remaining) error = difference + (remaining > 0 ? ' left to assign' : ' over the total')
  }
  const weights = method === 'equal' ? ids.map((memberId) => ({ memberId, amount: 1 })) : splits
  const amounts = error || !total ? [] : method === 'exact' ? splits : allocate(total, weights)
  return { wholeGroup, ids, splits, error, amounts }
}

function ExpenseForm({
  expense,
  groups,
  groupId,
  viewerId,
  save,
  close,
}: {
  expense?: Expense
  groups: Group[]
  groupId?: string
  viewerId: string
  save: Save
  close: () => void
}) {
  const [selected, setSelected] = useState(groupId ?? groups[0]?.id)
  const group = groups.find((item) => item.id === selected)!
  const unit = 10 ** minorDigits(group.currency)
  const [title, setTitle] = useState(expense?.title ?? '')
  const [totalText, setTotalText] = useState(expense ? String(expense.total / unit) : '')
  const [manualCategory, setManualCategory] = useState<Category | undefined>(expense?.category)
  const [split, setSplit] = useState(() => initialSplit(group, expense))
  const [draft, setDraft] = useState<SplitDraft>()
  const editButton = useRef<HTMLButtonElement>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const category = manualCategory ?? suggestCategory(title)
  const self = group.members.find((person) => person.userId === viewerId)!
  const step = unit === 1 ? '1' : '0.01'
  const multiple = expense && expense.payers.length > 1
  const money = (amount: number) => formatMoney(amount, group.currency)
  let total = 0
  try {
    total = parseMoney(totalText, group.currency)
  } catch {
    /* Allow partial amounts while typing. */
  }
  const { ids, splits, wholeGroup, error, amounts } = splitPreview(group, draft ?? split, total)
  const yourShare = amounts.find((row) => row.memberId === self.id)?.amount
  const count = ids.length + ' ' + (ids.length === 1 ? 'person' : 'people')
  const summary =
    split.method === 'equal'
      ? 'Equally · ' + (wholeGroup ? 'Everyone (' + ids.length + ')' : count)
      : labels[split.method] + ' · ' + count
  function finishSplit(apply: boolean) {
    if (apply && draft) setSplit(draft)
    setDraft(undefined)
    requestAnimationFrame(() => editButton.current?.focus())
  }
  return (
    <Modal
      title={draft ? 'Edit split' : expense ? 'Edit expense' : 'Add expense'}
      description={draft || groupId ? group.name : undefined}
      onClose={() => (draft ? finishSplit(false) : close())}
    >
      {draft ? (
        <div className="split-screen">
          <div className="split-top">
            <Button ref={backButton} variant="ghost" size="small" onClick={() => finishSplit(false)}>
              <ArrowLeft size={16} />
              Back
            </Button>
            <strong>{total ? money(total) : 'Amount pending'}</strong>
          </div>
          <Tabs
            value={draft.method}
            onValueChange={(method) => setDraft({ ...draft, method: method as Method })}
          >
            <TabsList className="split-methods" aria-label="Split method">
              {methods.map((method) => (
                <TabsTrigger key={method} value={method}>
                  {{ equal: 'Equal', exact: 'Exact', percentage: 'Percent', shares: 'Shares' }[method]}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="split-top">
            <span>
              {ids.length} of {group.members.length} selected
            </span>
            <Button
              variant="ghost"
              size="small"
              onClick={() => {
                const all = ids.length === group.members.length
                setDraft({ ...draft, follow: !all, ids: all ? [] : group.members.map((person) => person.id) })
              }}
            >
              {ids.length === group.members.length ? 'Clear all' : 'Select all'}
            </Button>
          </div>
          {draft.method === 'equal' && (
            <Label className="follow-members">
              <Checkbox
                checked={draft.follow}
                onCheckedChange={(follow) =>
                  setDraft({ ...draft, follow, ids: group.members.map((person) => person.id) })
                }
              />
              Include everyone who joins later
            </Label>
          )}
          <div className="split-people">
            {group.members.map((person, index) => {
              const checked = ids.includes(person.id)
              const key = draft.method + person.id
              const share = amounts.find((row) => row.memberId === person.id)
              return (
                <div className="split-row" key={person.id}>
                  <Label>
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(include) => {
                        const next = include ? [...ids, person.id] : ids.filter((id) => id !== person.id)
                        setDraft({ ...draft, ids: next, follow: next.length === group.members.length })
                      }}
                    />
                    <Avatar name={person.name} index={index} />
                    <span>{person.id === self.id ? 'You' : person.name}</span>
                  </Label>
                  {checked && draft.method !== 'equal' && (
                    <div className="split-value">
                      <Input
                        key={key}
                        aria-label={labels[draft.method] + ' for ' + person.name}
                        type="number"
                        min="0"
                        step={draft.method === 'shares' ? '1' : draft.method === 'percentage' ? '0.01' : step}
                        inputMode={draft.method === 'shares' ? 'numeric' : 'decimal'}
                        placeholder="0"
                        value={draft.values[key] ?? (draft.method === 'shares' ? '1' : '')}
                        onChange={(event) =>
                          setDraft({ ...draft, values: { ...draft.values, [key]: event.target.value } })
                        }
                      />
                      <small>
                        {draft.method === 'percentage'
                          ? '%'
                          : draft.method === 'exact'
                            ? group.currency
                            : 'shares'}
                      </small>
                    </div>
                  )}
                  {share && draft.method !== 'exact' && <strong>{money(share.amount)}</strong>}
                </div>
              )
            })}
          </div>
          <div className="split-footer">
            <span aria-live="polite" className={error ? 'negative' : 'positive'}>
              {error || (total ? 'Total ' + money(total) : count)}
            </span>
            <Button disabled={!!error} onClick={() => finishSplit(true)}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <Form
          cancel={close}
          action={expense ? 'Save changes' : 'Save expense'}
          submit={async () => {
            if (!total) throw new Error('Enter a valid expense amount.')
            if (error) throw new Error('Edit split · ' + error)
            await save('/groups/' + group.id + '/expenses' + (expense ? '/' + expense.id : ''), {
              title,
              total,
              category,
              method: split.method,
              splits,
              wholeGroup,
              revision: expense?.revision ?? 0,
              payers: multiple
                ? expense.payers
                : [{ memberId: expense?.payers[0].memberId ?? self.id, amount: total }],
            })
            close()
          }}
        >
          {!groupId && (
            <Label>
              Group
              <Choice
                label="Group"
                value={selected}
                items={namedOptions(groups)}
                onValueChange={(id) => {
                  const next = groups.find((item) => item.id === id)!
                  setSelected(id)
                  setSplit(initialSplit(next))
                  if (next.currency !== group.currency) setTotalText('')
                }}
              />
            </Label>
          )}
          <Label>
            Description
            <Input
              required
              maxLength={80}
              placeholder="e.g. Dinner, fuel or groceries"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Label>
          <div className="fields-row">
            <Label>
              Amount ({group.currency})
              <Input
                name="total"
                required
                type="number"
                inputMode="decimal"
                min={step}
                step={step}
                placeholder="0.00"
                readOnly={multiple}
                value={totalText}
                onChange={(event) => setTotalText(event.target.value)}
              />
            </Label>
            <Label>
              Category
              <Choice
                label="Category"
                value={category}
                onValueChange={(value) => setManualCategory(value as Category)}
                items={categories.map((value) => ({ value, label: value[0].toUpperCase() + value.slice(1) }))}
              />
            </Label>
          </div>
          {multiple && (
            <p className="field-help">The total is fixed because multiple people paid this expense.</p>
          )}
          {expense && !multiple && expense.payers[0].memberId !== self.id && (
            <p className="field-help">
              Paid by {group.members.find((person) => person.id === expense.payers[0].memberId)?.name}
            </p>
          )}
          {expense && ['percentage', 'shares'].includes(expense.method) && !expense.weights && (
            <p className="field-help">This older split was saved as exact amounts.</p>
          )}
          <Button
            type="button"
            ref={editButton}
            variant="plain"
            className="split-summary"
            onClick={() => {
              setDraft(split)
              requestAnimationFrame(() => backButton.current?.focus())
            }}
          >
            <Users size={19} />
            <span>
              <strong>{summary}</strong>
              <small className={error ? 'negative' : ''}>
                {error ||
                  (total
                    ? yourShare === undefined
                      ? 'You’re excluded'
                      : 'Your share ' + money(yourShare)
                    : 'Split between ' + count)}
              </small>
            </span>
            <span className="text-link">
              Edit split <ChevronRight size={16} />
            </span>
          </Button>
        </Form>
      )}
    </Modal>
  )
}

function InviteForm({ group, memberId, save }: { group: Group; memberId?: string; save: Save }) {
  const [url, setUrl] = useState('')
  const [copied, setCopied] = useState(false)
  return url ? (
    <div className="form">
      <Label>
        Invite link
        <Input readOnly value={url} onFocus={(event) => event.target.select()} />
      </Label>
      <Button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
          } catch {
            setCopied(false)
            document.querySelector<HTMLInputElement>('input[readonly]')?.select()
          }
        }}
      >
        {copied ? <Check size={17} /> : <Clipboard size={17} />}
        {copied ? 'Copied' : 'Copy link'}
      </Button>
    </div>
  ) : (
    <Form
      action="Create invite link"
      submit={async () => {
        const { token } = await save('/groups/' + group.id + '/invites', { friendId: memberId })
        setUrl(new URL('/join/' + token, window.location.origin).toString())
      }}
    >
      <p className="invite-note">
        <Link2 size={20} />{' '}
        {memberId
          ? 'The first person to accept this link will take over the guest’s existing balance and history.'
          : 'Anyone with this link can join the group and participate in existing whole-group equal splits.'}{' '}
        The link expires in seven days.
      </p>
    </Form>
  )
}

export function Editor({
  panel,
  dashboard,
  viewerId,
  save,
  close,
}: {
  panel: Panel
  dashboard: Dashboard
  viewerId: string
  save: Save
  close: () => void
}) {
  const group = 'groupId' in panel ? dashboard.groups.find((item) => item.id === panel.groupId) : undefined
  const [friendId, setFriendId] = useState('')
  const friend = dashboard.friends.find((item) => item.id === friendId)
  if (panel.type === 'group')
    return (
      <Modal title="New group" description="Keep shared expenses together." onClose={close}>
        <Form
          action="Create group"
          cancel={close}
          submit={async (data) => {
            await save('/groups', Object.fromEntries(data))
            close()
          }}
        >
          <Label>
            Group name
            <Input name="name" required maxLength={80} placeholder="e.g. Goa Getaway" />
          </Label>
          <div className="fields-row">
            <Label>
              Currency
              <Choice
                label="Currency"
                name="currency"
                defaultValue="INR"
                items={currencies.map((value) => ({ value, label: value }))}
              />
            </Label>
            <Label>
              Group type
              <Choice
                label="Group type"
                name="theme"
                defaultValue="travel"
                items={themes.map((value) => ({ value, label: themeMetadata[value].label }))}
              />
            </Label>
          </div>
        </Form>
      </Modal>
    )
  if (panel.type === 'friend')
    return (
      <Modal
        title="Add a friend"
        description="Save someone to your list so you can add them to groups."
        onClose={close}
      >
        <Form
          action="Add friend"
          cancel={close}
          submit={async (data) => {
            await save('/friends', { name: data.get('name') })
            close()
          }}
        >
          <Label>
            Name
            <Input name="name" required maxLength={80} placeholder="Friend’s name" />
          </Label>
        </Form>
      </Modal>
    )
  if (panel.type === 'expense')
    return (
      <ExpenseForm
        expense={panel.expense}
        groups={dashboard.groups}
        groupId={panel.groupId}
        viewerId={viewerId}
        save={save}
        close={close}
      />
    )
  if (!group) return null
  if (panel.type === 'history')
    return <ExpenseHistory group={group} expense={panel.expense} viewerId={viewerId} close={close} />
  if (panel.type === 'delete')
    return (
      <Modal title="Delete expense?" description={group.name} onClose={close}>
        <Form
          cancel={close}
          action="Delete expense"
          submit={async () => {
            await save('/groups/' + group.id + '/expenses/' + panel.expense.id + '/delete', {
              revision: panel.expense.revision ?? 0,
            })
            close()
          }}
        >
          <strong>
            {panel.expense.title} · {formatMoney(panel.expense.total, group.currency)}
          </strong>
          <p>
            This will recalculate balances for everyone in the group. Recorded payments still count. You can
            find the expense and its history under Deleted.
          </p>
        </Form>
      </Modal>
    )
  if (panel.type === 'invite')
    return (
      <Modal title={panel.memberId ? 'Invite this guest' : 'Invite to ' + group.name} onClose={close}>
        <InviteForm group={group} memberId={panel.memberId} save={save} />
      </Modal>
    )
  if (panel.type === 'guest')
    return (
      <Modal
        title="Add a guest"
        description="Guests join existing equal splits marked for everyone. This recalculates group balances."
        onClose={close}
      >
        <Form
          action="Add guest"
          cancel={close}
          submit={async (data) => {
            await save('/groups/' + group.id + '/guests', {
              name: friend?.name ?? data.get('name'),
              friendId: friend?.id,
            })
            close()
          }}
        >
          {dashboard.friends.length > 0 && (
            <Label>
              From friends
              <Choice
                label="From friends"
                value={friendId}
                onValueChange={setFriendId}
                items={[{ value: '', label: 'Enter a name' }, ...namedOptions(dashboard.friends)]}
              />
            </Label>
          )}
          {!friend && (
            <Label>
              Guest name
              <Input name="name" required maxLength={80} placeholder="Guest’s name" />
            </Label>
          )}
        </Form>
      </Modal>
    )
  if (panel.type !== 'settlement') return null
  const transfer = panel.transfer
  const digits = minorDigits(group.currency)
  return (
    <Modal title="Record settlement" description="Record a payment someone has already made." onClose={close}>
      <Form
        action="Record payment"
        cancel={close}
        submit={async (data) => {
          await save('/groups/' + group.id + '/settlements', {
            from: data.get('from'),
            to: data.get('to'),
            amount: parseMoney(String(data.get('amount')), group.currency),
          })
          close()
        }}
      >
        <div className="fields-row">
          <Label>
            Paid by
            <Choice
              label="Paid by"
              name="from"
              defaultValue={transfer?.from ?? group.members[0]?.id}
              items={namedOptions(group.members)}
            />
          </Label>
          <Label>
            Paid to
            <Choice
              label="Paid to"
              name="to"
              defaultValue={transfer?.to ?? group.members[1]?.id}
              items={namedOptions(group.members)}
            />
          </Label>
        </div>
        <Label>
          Amount ({group.currency})
          <Input
            name="amount"
            required
            type="number"
            inputMode="decimal"
            min={digits ? '.01' : '1'}
            step={digits ? '.01' : '1'}
            defaultValue={transfer ? transfer.amount / 10 ** digits : undefined}
            placeholder={formatMoney(0, group.currency)}
          />
        </Label>
      </Form>
    </Modal>
  )
}

export type AuthConfig = { google: boolean; github: boolean; email: boolean }
export function SignIn({
  providers,
  destination,
  onClose,
}: {
  providers: AuthConfig | undefined
  destination: string
  onClose: () => void
}) {
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function social(provider: 'google' | 'github') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: destination,
        errorCallbackURL: destination + '?signin=failed',
      })
      if (result.error) throw new Error(result.error.message)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign-in failed.')
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Sign in to SplitFree"
      description="Sync your groups and share expenses with friends."
      onClose={onClose}
    >
      <div className="form">
        {providers?.google && (
          <Button variant="outline" disabled={busy} onClick={() => social('google')}>
            <span className="provider-letter">G</span> Continue with Google
          </Button>
        )}
        {providers?.github && (
          <Button variant="outline" disabled={busy} onClick={() => social('github')}>
            <span className="provider-letter">GH</span> Continue with GitHub
          </Button>
        )}
        {!providers?.google && !providers?.github && !providers?.email && (
          <p className="muted">
            {providers
              ? 'Sign-in providers haven’t been configured. You can still explore the demo.'
              : 'Sign-in settings are unavailable. Try again when you’re online.'}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {providers?.email && (
        <>
          <Form
            key={String(register)}
            action={register ? 'Create local account' : 'Sign in locally'}
            submit={async (data) => {
              const email = String(data.get('email'))
              const password = String(data.get('password'))
              const result = register
                ? await authClient.signUp.email({ email, password, name: String(data.get('name')) })
                : await authClient.signIn.email({ email, password })
              if (result.error) throw new Error(result.error.message)
              window.location.assign(destination)
            }}
          >
            {register && (
              <Label>
                Name
                <Input name="name" required autoComplete="name" />
              </Label>
            )}
            <Label>
              Email
              <Input name="email" required type="email" autoComplete="email" />
            </Label>
            <Label>
              Password
              <Input
                name="password"
                required
                type="password"
                minLength={8}
                autoComplete={register ? 'new-password' : 'current-password'}
              />
            </Label>
          </Form>
          <Button variant="ghost" onClick={() => setRegister(!register)}>
            {register ? 'Already have an account?' : 'Create a local account'}
          </Button>
        </>
      )}
    </Modal>
  )
}
