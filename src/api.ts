import { z } from 'zod'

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
const account = z.strictObject({
  id,
  masked_email: z.string().regex(/^(?:.•••@.•••|•••)$/u),
  plan: z.enum(['free', 'pro', 'ultra']),
  suspended: z.boolean(),
  version: revision,
})
const cursor = z.string().regex(/^[1-9]\d{0,18}$/)
const access = z
  .string()
  .regex(
    /^(?:active|suspended|free|pro|ultra|(?:observer|support|auditor|administrator)(?:\.(?:active|disabled))?)$/,
  )
const event = z.strictObject({
  sequence: cursor,
  occurred_at: count,
  actor_id: id.nullable(),
  action: z.enum(actions),
  outcome: z.enum(['ok', 'denied', 'conflict', 'invalid']),
  subject_id: id.nullable(),
  reason: z.enum(reasons).nullable(),
  previous: access.nullable(),
  current: access.nullable(),
})
const overview = z.strictObject({
  updated_at: count,
  accounts: z.strictObject({ active: count, suspended: count }),
  relay: z.strictObject({
    configured: z.boolean(),
    connected: z.boolean(),
    ready: count,
    pending: count,
    closing: count,
  }),
  agents: z.strictObject({ configured: z.boolean(), bound: count, online: count }),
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
export type View = 'overview' | 'accounts' | 'operators' | 'audit'
export type Snapshot =
  | { view: 'overview'; value: Overview }
  | { view: 'accounts'; value: Page<Account> }
  | { view: 'operators'; value: Page<Operator> }
  | { view: 'audit'; value: Page<Event> }

export function views(role: Role): View[] {
  switch (role) {
    case 'observer':
      return ['overview']
    case 'support':
      return ['overview', 'accounts']
    case 'auditor':
      return ['overview', 'audit']
    case 'administrator':
      return ['overview', 'accounts', 'operators', 'audit']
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
    signal?: AbortSignal
  } = {},
): Promise<T> {
  const { method, csrf, body, version, signal } = options
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (csrf) headers['X-CSRF-Token'] = csrf
  if (version !== undefined) headers['If-Match'] = '"' + revision.parse(version) + '"'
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
