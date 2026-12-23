import { afterEach, expect, it, vi } from 'vitest'
import { api, type Session } from '../api'
import {
  activeBudget,
  budgetSchema,
  bytes,
  canApply,
  checkSample,
  estimate,
  readUtc,
  stamp,
  utcInput,
  type ActiveBudget,
  type BudgetChange,
  type Sample,
} from './model'

const now = Date.UTC(2026, 11, 17, 18, 25, 41, 210)
const example: Sample = {
  period_start_ms: now - 4_000_000,
  period_end_ms: now + 8_000_000,
  covered_until_ms: now - 1000,
  observed_at_ms: now,
  confirmed_bytes: '289',
  unreported_upper_bytes: '40',
  outstanding_bytes: '1',
}
const locked: ActiveBudget = {
  enabled: true,
  relay_id: 'dabf9150-1d5f-434f-a02d-5ef8b009c5a1',
  version: 1,
  mode: 'locked',
  reason: 'startup',
  limit_bytes: '1000',
  safety_bytes: '65',
  min_admission_bytes: '120',
  sample_ttl_secs: 120,
  drain_seconds: 45,
  max_billed_bps: 8,
  remaining_bytes: null,
  valid_until_ms: null,
  drain_until_ms: null,
  resume_allowed: false,
  snapshot: null,
}
const fresh: ActiveBudget = {
  ...locked,
  version: 2,
  reason: 'healthy',
  remaining_bytes: '605',
  valid_until_ms: now + 120000,
  resume_allowed: true,
  snapshot: example,
}
const session: Session = {
  operator: {
    id: '9dba9545-a329-42a3-a8cb-270df8920991',
    username: 'tester',
    role: 'administrator',
    version: 1,
    enabled: true,
  },
  csrf_token: 'a'.repeat(43),
  expires_at: Math.floor(now / 1000) + 3600,
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('uses millisecond UTC instants with strict round-tripping, independent of browser locale', () => {
  expect(readUtc('2026-12-17T18:25:41.21')).toBe(now)
  expect(readUtc(utcInput(now))).toBe(now)
  expect(readUtc('2026-12-17T18:25')).toBe(now - 41210)
  expect(stamp(now)).toBe('2026-12-17 18:25:41.210 UTC')
  for (const bad of [
    '2026-02-29T18:25',
    '2026-01-01T24:01',
    '1970-01-01T00:00',
    '2026-12-17T18:25:41+02:00',
    '2026-12-17T18:25Z',
    '2026-12-17T18:25:41.9997',
  ])
    expect(readUtc(bad)).toBeUndefined()
})
it('accepts canonical byte strings only and saturates deductions safely', () => {
  const max = '18446744073709551615'
  expect(bytes.safeParse(max).success).toBe(true)
  for (const bad of [
    '',
    null,
    1,
    '00',
    '02',
    '+1',
    '-1',
    ' 4',
    '4 ',
    '4.0',
    '9e5',
    '12\n',
    '１',
    '18446744073709551616',
  ])
    expect(bytes.safeParse(bad).success).toBe(false)
  expect(estimate(locked, example)).toBe(605n)
  expect(
    estimate(locked, {
      ...example,
      confirmed_bytes: max,
      unreported_upper_bytes: max,
      outstanding_bytes: max,
    }),
  ).toBe(0n)
})
it('accepts independent account-free node status and rejects contradictory server fields', () => {
  for (const value of [locked, fresh, { enabled: false }])
    expect(budgetSchema.safeParse(value).success).toBe(true)
  for (const patch of [
    { safety_bytes: '64' },
    { min_admission_bytes: '119' },
    { limit_bytes: '184' },
    { max_billed_bps: 9 },
    { max_billed_bps: Number.MAX_SAFE_INTEGER + 1 },
    { sample_ttl_secs: 3601 },
    { drain_seconds: 301 },
    { remaining_bytes: '604' },
    { remaining_bytes: null },
    { valid_until_ms: now + 119999 },
    { mode: 'drain' },
    { mode: 'open' },
    { drain_until_ms: now + 1000 },
    { reason: 'other' },
    { snapshot: null },
    { version: 0 },
    { usage: {} },
    { enabled: false },
    { relay_id: locked.relay_id.toUpperCase() },
  ])
    expect(activeBudget.safeParse({ ...fresh, ...patch }).success).toBe(false)
})
it('checks non-calendar provider periods, monotonicity and fresh observations', () => {
  const newer = { ...example, observed_at_ms: now + 5 }
  expect(checkSample(fresh, newer, now + 5)).toBeUndefined()
  expect(checkSample(fresh, example, now)).toBe('old')
  expect(checkSample(fresh, newer, now)).toBe('future')
  expect(checkSample(fresh, newer, now + 120005)).toBe('expired')
  expect(checkSample(fresh, { ...newer, confirmed_bytes: '288' }, now + 9)).toBe('decrease')
  expect(checkSample(fresh, { ...newer, covered_until_ms: now - 1500 }, now + 9)).toBe('decrease')
  expect(checkSample(fresh, { ...newer, period_end_ms: now + 20 }, now + 9)).toBe('overlap')
  expect(checkSample(fresh, { ...newer, covered_until_ms: now + 8 }, now + 9)).toBe('shape')
  const next = example.period_end_ms
  expect(
    checkSample(
      fresh,
      {
        ...example,
        period_start_ms: next,
        period_end_ms: next + 5000,
        covered_until_ms: next,
        observed_at_ms: next,
        confirmed_bytes: '0',
      },
      next,
    ),
  ).toBeUndefined()
})
it('never infers admission permission from budget alone or from a drain', () => {
  const open: ActiveBudget = { ...fresh, mode: 'open', resume_allowed: false }
  expect(canApply(locked, 'resume', now)).toBe(false)
  expect(canApply(fresh, 'resume', now)).toBe(true)
  expect(canApply(fresh, 'resume', now + 120000)).toBe(false)
  expect(canApply(open, 'drain', now)).toBe(true)
  expect(canApply({ ...open, mode: 'drain' }, 'resume', now)).toBe(false)
  expect(canApply(locked, 'stop', now)).toBe(true)
})
it('cannot write in a read-only role, pass free text or bypass preconditions', async () => {
  const send = vi.fn()
  vi.stubGlobal('fetch', send)
  for (const role of ['observer', 'support', 'auditor'] as const) {
    await expect(
      api.changeBudget(
        { ...session, operator: { ...session.operator, role } },
        locked,
        { mode: 'stop' },
        'review',
      ),
    ).rejects.toMatchObject({ status: 403 })
  }
  await expect(
    api.changeBudget(session, locked, { mode: 'resume' }, 'review'),
  ).rejects.toMatchObject({ status: 412 })
  await expect(
    api.changeBudget(session, locked, { mode: 'stop', memo: 'x' } as BudgetChange, 'review'),
  ).rejects.toMatchObject({ status: 400 })
  await expect(
    api.changeBudget(session, locked, { mode: 'stop' }, 'x' as 'review'),
  ).rejects.toMatchObject({ status: 400 })
  expect(send).not.toHaveBeenCalled()
})
it('uses one conditional request and accepts only a later revision for the same relay', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(now)
  const latest = { ...fresh, mode: 'locked', resume_allowed: false, version: 7 }
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json(latest))
    .mockResolvedValueOnce(Response.json(fresh))
    .mockResolvedValueOnce(Response.json({ ...latest, relay_id: session.operator.id }))
    .mockRejectedValueOnce(new Error())
  vi.stubGlobal('fetch', send)
  expect(await api.changeBudget(session, fresh, { mode: 'resume' }, 'request')).toEqual(latest)
  const [url, opts] = send.mock.calls[0]!
  expect(url).toBe('/admin/v1/node-budget/mode')
  expect(opts).toMatchObject({
    method: 'PUT',
    cache: 'no-store',
    redirect: 'error',
    credentials: 'same-origin',
  })
  expect(opts.headers['If-Match']).toBe('"2"')
  expect(opts.headers['X-CSRF-Token']).toBe(session.csrf_token)
  expect(opts.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/)
  expect(JSON.parse(opts.body)).toEqual({ mode: 'resume', reason: 'request', confirm: true })
  for (const status of [502, 502, 0])
    await expect(
      api.changeBudget(session, fresh, { mode: 'stop' }, 'security'),
    ).rejects.toMatchObject({ status })
  expect(send).toHaveBeenCalledTimes(4)
  expect(new Set(send.mock.calls.map(([, opts]) => opts.headers['Idempotency-Key'])).size).toBe(4)
})
