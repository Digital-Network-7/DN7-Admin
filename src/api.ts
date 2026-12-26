import { z } from 'zod'
import {
  activeBudget,
  states,
  budgetSchema,
  decision as budgetDecision,
  canApply,
  checkSample,
  type Budget,
  type ActiveBudget,
  type BudgetChange,
} from './budget/model'

const id = z.uuidv4().regex(/^[0-9a-f-]{36}$/)
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const revision = count.min(1)
export const roles = ['observer', 'support', 'auditor', 'administrator'] as const
const role = z.enum(roles)
export type Role = z.infer<typeof role>
export const reasons = ['review', 'request', 'security'] as const
export type Reason = (typeof reasons)[number]
export const actions = [
  'operator.provision',
  'login',
  'logout',
  'overview',
  'accounts.list',
  'account.state',
  'membership.read',
  'membership.change',
  'membership.replay',
  'membership.expire',
  'operators.list',
  'operator.access',
  'audit.list',
  'budget.read',
  'budget.snapshot',
  'budget.resume',
  'budget.drain',
  'budget.stop',
  'budget.replay',
  'me',
] as const
const operator = z.strictObject({
  id,
  username: z.string().regex(/^[a-z][a-z0-9_.-]{2,31}$/),
  role,
  enabled: z.boolean(),
  version: revision,
})
const authenticated = z.strictObject({
  operator: operator.extend({ enabled: z.literal(true) }),
  csrf_token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  expires_at: count,
})
const tier = z.enum(['free', 'pro', 'ultra'])
const timestamp = count.max(253402300799)
const membership = z
  .strictObject({
    plan: tier,
    revision,
    starts_at: timestamp,
    ends_at: timestamp.nullable(),
  })
  .refine((value) =>
    value.plan === 'free'
      ? value.ends_at === null
      : value.ends_at !== null && value.ends_at > value.starts_at,
  )
export type Membership = z.infer<typeof membership>
export type Decision =
  | { command: 'grant' | 'replace'; plan: 'pro' | 'ultra'; ends_at: number }
  | { command: 'end'; plan: 'free'; ends_at: null }

const account = z.strictObject({
  id,
  masked_email: z.string().regex(/^(?:.•••@.•••|•••)$/u),
  plan: tier,
  suspended: z.boolean(),
  version: revision,
})
const cursor = z.string().regex(/^[1-9]\d{0,18}$/)
const access = z
  .string()
  .regex(
    /^(?:active|suspended|free|pro|ultra|(?:observer|support|auditor|administrator)(?:\.(?:active|disabled))?)$/,
  )
const event = z
  .strictObject({
    sequence: cursor,
    occurred_at: timestamp,
    actor_id: id.nullable(),
    action: z.enum(actions),
    outcome: z.enum(['ok', 'denied', 'conflict', 'invalid']),
    subject_id: id.nullable(),
    reason: z.enum(reasons).nullable(),
    previous: z.union([access, z.enum(states)]).nullable(),
    current: z.union([access, z.enum(states)]).nullable(),
  })
  .refine((record) => {
    const expected = record.action.startsWith('budget.') ? z.enum(states) : access
    return [record.previous, record.current].every(
      (value) => value === null || expected.safeParse(value).success,
    )
  })
const region = z.strictObject({
  eligible: count,
  frozen_limit: count,
  frozen_region: count,
  disabled: count,
})
const networks = z.strictObject({
  updated_at: timestamp.min(1),
  mainland: region.extend({ frozen_region: z.literal(0) }),
  overseas: region,
  deliveries: z.strictObject({ acknowledged: count, pending: count, retrying: count }),
  forwarding: z.literal(false),
})
export type NetworkOverview = z.infer<typeof networks>

const placements = z
  .strictObject({
    updated_at: timestamp.min(1),
    next_handover_at: timestamp.min(1).nullable(),
    ready: count,
    pending: z
      .strictObject({
        waiting: count,
        offered: count,
        confirming: count,
        switching: count,
      })
      .optional(),
    nodes: z.strictObject({ configured: count.max(99), connected: count.max(99) }),
    devices: z.strictObject({
      unassigned: count,
      stable: count,
      scheduled: count,
      awaiting_confirmation: count,
      missing_replacement: count,
      expired: count,
    }),
  })
  .refine(({ updated_at, next_handover_at, ready, pending, nodes, devices }) => {
    const bound =
      devices.stable +
      devices.scheduled +
      devices.awaiting_confirmation +
      devices.missing_replacement +
      devices.expired
    const total = bound + devices.unassigned
    const inProgress = pending
      ? pending.waiting + pending.offered + pending.confirming + pending.switching
      : 0
    return (
      Number.isSafeInteger(total) &&
      ready <= bound &&
      ready + inProgress <= total &&
      nodes.connected <= nodes.configured &&
      (devices.scheduled === 0
        ? next_handover_at === null
        : next_handover_at !== null && next_handover_at > updated_at)
    )
  })
export type PlacementOverview = z.infer<typeof placements>

const relayStatus = z.strictObject({ configured: z.boolean(), connected: z.boolean() })
const legacyOverview = z.strictObject({
  updated_at: timestamp,
  accounts: z.strictObject({ active: count, suspended: count }),
  relay: relayStatus.extend({
    ready: count,
    pending: count,
    closing: count,
  }),
  agents: z.strictObject({ configured: z.boolean(), bound: count, online: count }),
})
const serviceOverview = legacyOverview.extend({
  file_relay: relayStatus,
  agents: legacyOverview.shape.agents.extend({ pairing_available: z.boolean() }),
})
const admission = z.enum(['legacy', 'ready', 'stale', 'stopped']).nullable()
const health = z.strictObject({
  agent_history: z.enum(['active', 'paused']),
  metering_dates: z.enum(['disabled', 'active', 'paused']),
  terminal_admission: admission,
  file_admission: admission,
})
export type OverviewHealth = z.infer<typeof health>
const healthOverview = serviceOverview.extend({ health })
const overview = z.union([healthOverview, serviceOverview, legacyOverview]).refine((report) => {
  const { relay, agents } = report
  if ((relay.connected && !relay.configured) || agents.online > agents.bound) return false
  // The legacy flag could describe enrollment rather than control credentials.
  if (!('file_relay' in report)) return true
  if (
    'health' in report &&
    (relay.connected !== (report.health.terminal_admission !== null) ||
      report.file_relay.connected !== (report.health.file_admission !== null))
  )
    return false
  return (
    (!report.file_relay.connected || report.file_relay.configured) &&
    (agents.configured || (agents.online === 0 && !report.agents.pairing_available))
  )
})
function page<T extends z.ZodType>(schema: T, after: z.ZodType<string>) {
  return z.strictObject({ items: z.array(schema).max(40), next_cursor: after.nullable() })
}
export type Operator = z.infer<typeof operator>
export type Account = z.infer<typeof account>
export type Session = z.infer<typeof authenticated>
export type Event = z.infer<typeof event>
export type Overview = z.infer<typeof overview>
export type Page<T> = { items: T[]; next_cursor: string | null }
export type View =
  'overview' | 'placements' | 'networks' | 'budget' | 'accounts' | 'operators' | 'audit'
export type Snapshot =
  | { view: 'overview'; value: Overview }
  | { view: 'placements'; value: PlacementOverview }
  | { view: 'networks'; value: NetworkOverview }
  | { view: 'budget'; value: Budget }
  | { view: 'accounts'; value: Page<Account> }
  | { view: 'operators'; value: Page<Operator> }
  | { view: 'audit'; value: Page<Event> }

export function views(role: Role): View[] {
  switch (role) {
    case 'observer':
      return ['overview', 'placements', 'networks', 'budget']
    case 'support':
      return ['overview', 'placements', 'networks', 'accounts']
    case 'auditor':
      return ['overview', 'placements', 'networks', 'audit']
    case 'administrator':
      return ['overview', 'placements', 'networks', 'budget', 'accounts', 'operators', 'audit']
  }
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super('Operator request failed')
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: {
    method?: 'POST' | 'PUT'
    csrf?: string
    body?: unknown
    version?: number
    operation?: string
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const { method, csrf, body, version, signal } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (path === 'overview/placements' && !method)
    headers.Accept = 'application/json;profile=dn7-standby, application/json'
  if (path === 'overview' && !method) {
    headers['X-DN7-Overview-Services'] = '1'
    headers['X-DN7-Overview-Health'] = '1'
  }
  if (csrf) headers['X-CSRF-Token'] = csrf
  if (version !== undefined) headers['If-Match'] = '"' + revision.parse(version) + '"'
  if (options.operation !== undefined) headers['Idempotency-Key'] = id.parse(options.operation)
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const timeout = AbortSignal.timeout(18000)
  let response: Response
  try {
    response = await fetch('/admin/v1/' + path, {
      method: method ?? 'GET',
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      // Keep Firefox's same-origin POST Origin while withholding URL paths.
      referrerPolicy: 'strict-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    })
  } catch {
    throw new HttpError(0)
  }
  if (!response.ok) throw new HttpError(response.status)
  try {
    if (response.status === 204) return schema.parse(undefined)
    if (
      response.status !== 200 ||
      response.headers.get('content-type')?.split(';')[0] !== 'application/json'
    )
      throw new Error()
    return schema.parse(await response.json())
  } catch {
    throw new HttpError(502)
  }
}

export const api = {
  login: (username: string, password: string) =>
    request('auth/login', authenticated, { method: 'POST', body: { username, password } }),
  me: (signal?: AbortSignal) => request('auth/me', authenticated, { signal }),
  logout: (session: Session) =>
    request('auth/logout', z.undefined(), { method: 'POST', csrf: session.csrf_token }),
  async load(view: View, after: string | null, signal?: AbortSignal): Promise<Snapshot> {
    const query =
      after === null
        ? ''
        : view === 'audit'
          ? '?before=' + cursor.parse(after)
          : '?after=' + id.parse(after)
    switch (view) {
      case 'budget':
        if (after !== null) throw new HttpError(400)
        return { view, value: await request('node-budget', budgetSchema, { signal }) }
      case 'placements':
        if (after !== null) throw new HttpError(400)
        return { view, value: await request('overview/placements', placements, { signal }) }
      case 'networks':
        if (after !== null) throw new HttpError(400)
        return { view, value: await request('overview/networks', networks, { signal }) }
      case 'overview':
        return { view, value: await request('overview', overview, { signal }) }
      case 'accounts':
        return { view, value: await request('accounts' + query, page(account, id), { signal }) }
      case 'operators':
        return { view, value: await request('operators' + query, page(operator, id), { signal }) }
      case 'audit':
        return { view, value: await request('audit' + query, page(event, cursor), { signal }) }
    }
  },
  async changeBudget(
    session: Session,
    before: ActiveBudget,
    proposal: BudgetChange,
    reason: Reason,
  ) {
    if (session.operator.role !== 'administrator') throw new HttpError(403)
    const change = budgetDecision.safeParse(proposal)
    if (!activeBudget.safeParse(before).success || !change.success || !reasons.includes(reason))
      throw new HttpError(400)
    const now = Date.now()
    if ('snapshot' in change.data) {
      if (checkSample(before, change.data.snapshot, now)) throw new HttpError(400)
    } else if (!canApply(before, change.data.mode, now)) throw new HttpError(412)
    const path = 'snapshot' in change.data ? 'snapshot' : 'mode'
    const result = await request('node-budget/' + path, activeBudget, {
      method: 'PUT',
      csrf: session.csrf_token,
      version: before.version,
      operation: crypto.randomUUID(),
      body: { ...change.data, reason, confirm: true },
    })
    // A replay can describe a newer lock. Never infer the resulting mode
    // from the requested operation or assume the revision rose by one.
    if (result.relay_id !== before.relay_id || result.version <= before.version)
      throw new HttpError(502)
    return result
  },
  async membership(session: Session, item: Account, signal?: AbortSignal) {
    if (session.operator.role !== 'administrator') throw new HttpError(403)
    const value = await request('accounts/' + id.parse(item.id) + '/membership', membership, {
      signal,
    })
    const current = await api.me(signal)
    if (
      current.csrf_token !== session.csrf_token ||
      current.operator.id !== session.operator.id ||
      current.operator.role !== 'administrator'
    )
      throw new HttpError(401)
    if (value.plan !== item.plan) throw new HttpError(412)
    return value
  },
  async changeMembership(
    session: Session,
    item: Account,
    before: Membership,
    decision: Decision,
    reason: Reason,
  ) {
    if (session.operator.role !== 'administrator' || item.suspended) throw new HttpError(403)
    if (item.plan !== before.plan) throw new HttpError(412)
    if (
      decision.plan === before.plan ||
      (decision.command === 'grant') !== (before.plan === 'free')
    )
      throw new HttpError(400)
    const result = await request('accounts/' + id.parse(item.id) + '/membership', membership, {
      method: 'PUT',
      csrf: session.csrf_token,
      version: before.revision,
      operation: crypto.randomUUID(),
      body: { ...decision, reason, confirm: true },
    })
    if (
      result.revision !== before.revision + 1 ||
      result.plan !== decision.plan ||
      result.ends_at !== decision.ends_at
    )
      throw new HttpError(502)
    return result
  },
  changeAccount: (session: Session, item: Account, reason: Reason) =>
    request('accounts/' + id.parse(item.id) + '/state', z.undefined(), {
      method: 'PUT',
      csrf: session.csrf_token,
      version: item.version,
      body: { suspended: !item.suspended, reason, confirm: true },
    }),
  changeOperator: (
    session: Session,
    item: Operator,
    role: Role,
    enabled: boolean,
    reason: Reason,
  ) =>
    request('operators/' + id.parse(item.id) + '/access', z.undefined(), {
      method: 'PUT',
      csrf: session.csrf_token,
      version: item.version,
      body: { role, enabled, reason, confirm: true },
    }),
}
