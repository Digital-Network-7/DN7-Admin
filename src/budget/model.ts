import { z } from 'zod'

const maxBytes = (1n << 64n) - 1n
const positive = z.int().positive()
const instant = positive.max(253402300799999)
export const bytes = z
  .string()
  .max(20)
  .refine((value) => /^(?:0|[1-9][0-9]{0,19})$/.test(value) && BigInt(value) <= maxBytes)
export const providerSample = z
  .strictObject({
    period_start_ms: instant,
    period_end_ms: instant,
    covered_until_ms: instant,
    observed_at_ms: instant,
    confirmed_bytes: bytes,
    unreported_upper_bytes: bytes,
    outstanding_bytes: bytes,
  })
  .refine(
    (s) =>
      s.period_start_ms <= s.covered_until_ms &&
      s.covered_until_ms <= s.observed_at_ms &&
      s.observed_at_ms < s.period_end_ms,
  )
export type Sample = z.infer<typeof providerSample>
export const states = ['open', 'drain', 'locked'] as const
export const causes = [
  'startup',
  'manual',
  'healthy',
  'low',
  'exhausted',
  'expired',
  'period_end',
  'deadline',
  'rollback',
  'new_period',
] as const
const enabled = z.strictObject({
  enabled: z.literal(true),
  relay_id: z.uuidv4().regex(/^[0-9a-f-]{36}$/),
  version: positive,
  mode: z.enum(states),
  reason: z.enum(causes),
  limit_bytes: bytes,
  safety_bytes: bytes,
  min_admission_bytes: bytes,
  sample_ttl_secs: positive.max(3600),
  drain_seconds: positive.max(300),
  max_billed_bps: positive,
  remaining_bytes: bytes.nullable(),
  valid_until_ms: instant.nullable(),
  drain_until_ms: instant.nullable(),
  resume_allowed: z.boolean(),
  snapshot: providerSample.nullable(),
})
export function estimate(limit: { limit_bytes: string; safety_bytes: string }, s: Sample) {
  const remaining =
    BigInt(limit.limit_bytes) -
    BigInt(limit.safety_bytes) -
    BigInt(s.confirmed_bytes) -
    BigInt(s.unreported_upper_bytes) -
    BigInt(s.outstanding_bytes)
  return remaining > 0n ? remaining : 0n
}
// Physical bytes are independent of user-account accounting. Use integer
// arithmetic to avoid rounding a minimum reserve down by even one byte.
export const activeBudget = enabled.refine(
  (b) => {
    const rate = BigInt(b.max_billed_bps)
    const minimum = BigInt(b.min_admission_bytes),
      safety = BigInt(b.safety_bytes)
    if (
      safety * 8n < rate * 65n ||
      minimum * 8n < rate * BigInt(b.sample_ttl_secs) ||
      minimum + safety > BigInt(b.limit_bytes)
    )
      return false
    if ((b.mode === 'drain') !== (b.drain_until_ms !== null)) return false
    const s = b.snapshot
    if (!s)
      return (
        b.mode === 'locked' &&
        !b.resume_allowed &&
        b.remaining_bytes === null &&
        b.valid_until_ms === null
      )
    const remaining = estimate(b, s)
    const expires = Math.min(s.period_end_ms, s.observed_at_ms + b.sample_ttl_secs * 1000)
    return (
      b.remaining_bytes === String(remaining) &&
      b.valid_until_ms === expires &&
      (!b.resume_allowed || (b.mode === 'locked' && remaining >= minimum)) &&
      (b.drain_until_ms === null || b.drain_until_ms <= expires)
    )
  },
  { when: ({ value }) => enabled.safeParse(value).success },
)
export const budgetSchema = z.union([z.strictObject({ enabled: z.literal(false) }), activeBudget])
export type Budget = z.infer<typeof budgetSchema>
export type ActiveBudget = z.infer<typeof activeBudget>

export const decision = z.union([
  z.strictObject({ snapshot: providerSample }),
  z.strictObject({ mode: z.enum(['resume', 'drain', 'stop']) }),
])
export type BudgetChange = z.infer<typeof decision>
export type RequestKind = 'resume' | 'drain' | 'stop' | 'snapshot'

export function canApply(state: ActiveBudget, kind: RequestKind, now: number) {
  switch (kind) {
    case 'stop':
    case 'snapshot':
      return true
    case 'drain':
      return state.mode === 'open' && state.valid_until_ms !== null && now < state.valid_until_ms
    case 'resume':
      return (
        state.mode === 'locked' &&
        state.resume_allowed &&
        state.snapshot !== null &&
        state.valid_until_ms !== null &&
        now < state.valid_until_ms &&
        now < state.snapshot.period_end_ms
      )
  }
}

export type InvalidSample = 'shape' | 'expired' | 'future' | 'old' | 'decrease' | 'overlap'
export function checkSample(
  state: ActiveBudget,
  input: Sample,
  now: number,
): InvalidSample | undefined {
  if (!providerSample.safeParse(input).success) return 'shape'
  if (input.observed_at_ms > now) return 'future'
  if (now >= input.period_end_ms || now - input.observed_at_ms >= state.sample_ttl_secs * 1000)
    return 'expired'
  const prev = state.snapshot
  if (!prev) return
  if (input.observed_at_ms <= prev.observed_at_ms) return 'old'
  const same =
    input.period_start_ms === prev.period_start_ms && input.period_end_ms === prev.period_end_ms
  if (!same && input.period_start_ms < prev.period_end_ms) return 'overlap'
  if (
    same &&
    (input.covered_until_ms < prev.covered_until_ms ||
      BigInt(input.confirmed_bytes) < BigInt(prev.confirmed_bytes))
  )
    return 'decrease'
}

// datetime-local may omit seconds or the trailing digits of milliseconds.
// Its value is interpreted as an exact UTC time, regardless of browser zone.
export function readUtc(value: string) {
  const matched = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/.exec(value)
  if (!matched) return
  const canonical =
    matched[1] + ':' + (matched[2] ?? '00') + '.' + (matched[3] ?? '').padEnd(3, '0') + 'Z'
  const ms = Date.parse(canonical)
  if (instant.safeParse(ms).success && new Date(ms).toISOString() === canonical) return ms
}
export const utcInput = (ms: number) => new Date(ms).toISOString().slice(0, 23)
export const stamp = (ms: number) => utcInput(ms).replace('T', ' ') + ' UTC'
export function grouped(value: string) {
  // The decimal digits stay visible, including any residual bytes.
  return BigInt(value).toLocaleString('en-US') + ' B'
}
