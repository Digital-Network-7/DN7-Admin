import { describe, it, expect, vi, afterEach } from 'vitest'
import { api, views, type Session, type Account, roles } from './api'

const id = '9dba9545-a329-42a3-a8cb-270df8920991'
const token = 'a'.repeat(43)
const session: Session = {
  operator: { id, username: 'tester', role: 'administrator', version: 1, enabled: true },
  csrf_token: token,
  expires_at: 2000000000,
}
const account: Account = {
  id,
  version: 3,
  masked_email: 'p•••@e•••',
  plan: 'free',
  suspended: false,
}

afterEach(() => vi.unstubAllGlobals())

describe('operator scope', () => {
  it('does not advertise an action outside a role', () => {
    expect(roles.map(views)).toEqual([
      ['overview', 'placements', 'networks', 'budget'],
      ['overview', 'placements', 'networks', 'accounts'],
      ['overview', 'placements', 'networks', 'audit'],
      ['overview', 'placements', 'networks', 'budget', 'accounts', 'operators', 'audit'],
    ])
  })
  it('preserves the operator origin and sends an exact precondition', async () => {
    const call = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', call)
    await api.changeAccount(session, account, 'review')
    expect(call).toHaveBeenCalledTimes(1)
    expect(call).toHaveBeenCalledWith(
      '/admin/v1/accounts/' + id + '/state',
      expect.objectContaining({
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        mode: 'same-origin',
        referrerPolicy: 'strict-origin',
        headers: expect.objectContaining({ 'X-CSRF-Token': token, 'If-Match': '"3"' }),
        body: JSON.stringify({ suspended: true, reason: 'review', confirm: true }),
      }),
    )
  })
  it('never automatically repeats a failed change or exposes server error details', async () => {
    const call = vi.fn().mockResolvedValue(new Response('sensitive details', { status: 412 }))
    vi.stubGlobal('fetch', call)
    await expect(api.changeAccount(session, account, 'security')).rejects.toMatchObject({
      status: 412,
      message: 'Operator request failed',
    })
    expect(call).toHaveBeenCalledTimes(1)
  })
  it('rejects unexpected response fields, unmasked emails and invalid cursors', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...session, password_hash: 'not allowed' }))
      .mockResolvedValueOnce(
        Response.json({
          items: [{ ...account, masked_email: 'full@example.invalid' }],
          next_cursor: null,
        }),
      )
      .mockResolvedValueOnce(Response.json({ items: [account], next_cursor: '?scope=all' }))
    vi.stubGlobal('fetch', call)
    await expect(api.me()).rejects.toMatchObject({ status: 502 })
    await expect(api.load('accounts', null)).rejects.toMatchObject({ status: 502 })
    await expect(api.load('accounts', null)).rejects.toMatchObject({ status: 502 })
    await expect(api.load('operators', '../accounts')).rejects.toThrow()
    expect(call).toHaveBeenCalledTimes(3)
  })
  it('uses ascending object IDs and descending audit sequences', async () => {
    const call = vi
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json({ items: [], next_cursor: null })))
    vi.stubGlobal('fetch', call)
    await api.load('operators', id)
    await api.load('audit', '92')
    expect(call.mock.calls.map(([path]) => path)).toEqual([
      '/admin/v1/operators?after=' + id,
      '/admin/v1/audit?before=92',
    ])
  })
  it('bounds audit timestamps to the UTC years supported by the console', async () => {
    const event = {
      action: 'login',
      sequence: '1',
      actor_id: id,
      subject_id: null,
      outcome: 'ok',
      reason: null,
      previous: null,
      current: null,
    }
    const report = (occurred_at: number) =>
      Response.json({ items: [{ ...event, occurred_at }], next_cursor: null })
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(report(253402300799))
        .mockResolvedValueOnce(report(253402300800)),
    )
    await expect(api.load('audit', null)).resolves.toMatchObject({ view: 'audit' })
    await expect(api.load('audit', null)).rejects.toMatchObject({ status: 502 })
  })
})

describe('personal membership authority', () => {
  const before = { plan: 'free', revision: 9, starts_at: 1900000000, ends_at: null } as const
  const decision = { command: 'grant', plan: 'pro', ends_at: 1900010000 } as const
  const result = {
    plan: 'pro',
    revision: 10,
    starts_at: 1900000100,
    ends_at: decision.ends_at,
  } as const

  it('uses a fresh operation key with the entitlement revision and checks the full resulting decision', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(Response.json(result))
      .mockResolvedValueOnce(Response.json({ ...result, ends_at: 1900009000 }))
    vi.stubGlobal('fetch', call)
    await expect(
      api.changeMembership(session, account, before, decision, 'request'),
    ).resolves.toEqual(result)
    await expect(
      api.changeMembership(session, account, before, decision, 'request'),
    ).rejects.toMatchObject({ status: 502 })
    expect(call).toHaveBeenCalledTimes(2)
    const operations = new Set<string>()
    for (const [url, options] of call.mock.calls) {
      expect(url).toBe('/admin/v1/accounts/' + id + '/membership')
      expect(options.method).toBe('PUT')
      expect(options.headers['If-Match']).toBe('"9"')
      expect(options.headers['X-CSRF-Token']).toBe(token)
      expect(JSON.parse(options.body)).toEqual({ ...decision, reason: 'request', confirm: true })
      const key = options.headers['Idempotency-Key']
      expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      operations.add(key)
    }
    expect(operations.size).toBe(2)
  })
  it('rejects changed operator sessions before displaying entitlement details', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(Response.json(before))
      .mockResolvedValueOnce(Response.json({ ...session, csrf_token: 'c'.repeat(43) }))
    vi.stubGlobal('fetch', call)
    await expect(api.membership(session, account)).rejects.toMatchObject({ status: 401 })
  })
  it('refuses inconsistent terms, stale tier state and invalid automated changes', async () => {
    const call = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...before, ends_at: 1900010000 }))
      .mockResolvedValueOnce(Response.json({ ...result, ends_at: result.starts_at }))
      .mockResolvedValueOnce(Response.json({ ...result, ends_at: null }))
      .mockResolvedValueOnce(Response.json(result))
      .mockResolvedValueOnce(Response.json(session))
    vi.stubGlobal('fetch', call)
    for (let i = 0; i < 3; i++)
      await expect(api.membership(session, account)).rejects.toMatchObject({ status: 502 })
    await expect(api.membership(session, account)).rejects.toMatchObject({ status: 412 })
    const support = { ...session, operator: { ...session.operator, role: 'support' as const } }
    await expect(api.membership(support, account)).rejects.toMatchObject({ status: 403 })
    await expect(
      api.changeMembership(support, account, before, decision, 'review'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.changeMembership(session, { ...account, suspended: true }, before, decision, 'review'),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      api.changeMembership(session, account, before, { ...decision, command: 'replace' }, 'review'),
    ).rejects.toMatchObject({ status: 400 })
    expect(call).toHaveBeenCalledTimes(5)
  })
  it('never resends an operation after an uncertain result', async () => {
    const request = vi.fn().mockRejectedValue(new Error('connection lost'))
    vi.stubGlobal('fetch', request)
    await expect(
      api.changeMembership(session, account, before, decision, 'review'),
    ).rejects.toMatchObject({ status: 0 })
    expect(request).toHaveBeenCalledTimes(1)
  })
})

describe('operator service overview', () => {
  const legacy = {
    updated_at: 1950000000,
    accounts: { active: 1, suspended: 0 },
    relay: { configured: false, connected: false, ready: 0, pending: 0, closing: 0 },
    // Older servers could report enrollment expiry despite an online control.
    agents: { configured: false, bound: 1, online: 1 },
  }
  const report = {
    ...legacy,
    file_relay: { configured: true, connected: true },
    agents: { ...legacy.agents, configured: true, pairing_available: false },
  }
  const health = {
    agent_history: 'active',
    metering_dates: 'disabled',
    terminal_admission: null,
    file_admission: 'legacy',
  }
  it('requests health only on the private overview and accepts all three complete reports', async () => {
    const current = { ...report, health }
    const call = vi
      .fn()
      .mockResolvedValueOnce(Response.json(current))
      .mockResolvedValueOnce(Response.json(report))
      .mockResolvedValueOnce(Response.json(legacy))
      .mockResolvedValueOnce(Response.json(session))
    vi.stubGlobal('fetch', call)
    for (const value of [current, report, legacy]) {
      await expect(api.load('overview', null)).resolves.toEqual({ view: 'overview', value })
    }
    await api.me()
    expect(call).toHaveBeenCalledTimes(4)
    for (const [path, request] of call.mock.calls.slice(0, 3)) {
      expect(path).toBe('/admin/v1/overview')
      expect(request).toMatchObject({
        method: 'GET',
        credentials: 'same-origin',
        mode: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'X-DN7-Overview-Services': '1', 'X-DN7-Overview-Health': '1' },
      })
    }
    expect(call).toHaveBeenNthCalledWith(
      4,
      '/admin/v1/auth/me',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    )
  })
  it.each([
    ['ready', 'stopped', 'paused'],
    ['legacy', 'stale', 'active'],
    ['stopped', 'ready', 'disabled'],
    ['stale', 'legacy', 'active'],
  ])(
    'keeps admission and clock reports independent (%s, %s, %s)',
    async (terminal, file, dates) => {
      const value = {
        ...report,
        relay: { ...report.relay, configured: true, connected: true },
        health: {
          agent_history: 'paused',
          metering_dates: dates,
          terminal_admission: terminal,
          file_admission: file,
        },
      }
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(value)))
      await expect(api.load('overview', null)).resolves.toEqual({ view: 'overview', value })
    },
  )
  it.each([
    { agents: legacy.agents },
    { updated_at: 253402300800 },
    { file_relay: undefined },
    { file_relay: { connected: true, configured: false } },
    { file_relay: { ...report.file_relay, address: 'private' } },
    { relay: { ...report.relay, connected: true } },
    { agents: { ...report.agents, bound: 0 } },
    { agents: { ...report.agents, configured: false } },
    { agents: { ...report.agents, configured: false, online: 0, pairing_available: true } },
    { agents: { ...report.agents, pairing_available: null } },
    { health: null },
    { health: { ...health, agent_history: 'disabled' } },
    { health: { ...health, metering_dates: 'ok' } },
    { health: { ...health, terminal_admission: 'legacy' } },
    { health: { ...health, file_admission: null } },
    { health: { ...health, file_admission: 'unknown' } },
    { health: { ...health, file_admission: undefined } },
    { health: { ...health, offset: 5 } },
    { health, file_relay: undefined },
    { health, agents: legacy.agents },
    { health, relay: { ...report.relay, configured: true, connected: true } },
    { health, file_relay: { ...report.file_relay, connected: false } },
    { owner_id: id },
  ])('rejects a partial or inconsistent report without retrying (%j)', async (change) => {
    const call = vi.fn().mockResolvedValue(Response.json({ ...report, ...change }))
    vi.stubGlobal('fetch', call)
    await expect(api.load('overview', null)).rejects.toMatchObject({ status: 502 })
    expect(call).toHaveBeenCalledTimes(1)
  })
})

describe('private network overview', () => {
  const partition = { eligible: 1, frozen_limit: 0, frozen_region: 0, disabled: 0 }
  const report = {
    updated_at: 1950000000,
    mainland: partition,
    overseas: { ...partition, frozen_region: 3 },
    deliveries: { acknowledged: 1, pending: 2, retrying: 3 },
    forwarding: false,
  }
  it('uses the private read-only route and rejects cursors', async () => {
    const call = vi.fn().mockResolvedValue(Response.json(report))
    vi.stubGlobal('fetch', call)
    await expect(api.load('networks', null)).resolves.toEqual({ view: 'networks', value: report })
    expect(call).toHaveBeenCalledWith(
      '/admin/v1/overview/networks',
      expect.objectContaining({
        headers: { Accept: 'application/json' },
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
      }),
    )
    await expect(api.load('networks', id)).rejects.toMatchObject({ status: 400 })
    expect(call).toHaveBeenCalledTimes(1)
  })
  it.each([
    { forwarding: true },
    { mainland: { ...partition, frozen_region: 1 } },
    { overseas: { ...partition, eligible: -1 } },
    { deliveries: { ...report.deliveries, pending: 1.5 } },
    { deliveries: { ...report.deliveries, acknowledged: 2 ** 55 } },
    { updated_at: 0 },
    { owner_id: id },
    { overseas: { ...partition, members: [] } },
  ])('rejects unsafe or inconsistent metrics (%j)', async (change) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...report, ...change })))
    await expect(api.load('networks', null)).rejects.toMatchObject({ status: 502 })
  })
})

describe('private standby overview', () => {
  const pending = { waiting: 1, offered: 1, confirming: 0, switching: 1 }
  const report = {
    updated_at: 1950000000,
    next_handover_at: 1950000300,
    ready: 4,
    nodes: { configured: 3, connected: 2 },
    devices: {
      unassigned: 2,
      stable: 3,
      scheduled: 1,
      awaiting_confirmation: 0,
      missing_replacement: 0,
      expired: 1,
    },
  }
  it('reads a bounded operator-only report without identifiers', async () => {
    const request = vi.fn().mockResolvedValue(Response.json(report))
    vi.stubGlobal('fetch', request)
    expect(await api.load('placements', null)).toEqual({ view: 'placements', value: report })
    expect(request).toHaveBeenCalledWith(
      '/admin/v1/overview/placements',
      expect.objectContaining({
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json;profile=dn7-standby, application/json' },
      }),
    )
    await expect(api.load('placements', id)).rejects.toMatchObject({ status: 400 })
    expect(request).toHaveBeenCalledTimes(1)
  })
  it('allows pending phases up to the total inventory, including unassigned devices', async () => {
    const value = { ...report, pending }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(value)))
    await expect(api.load('placements', null)).resolves.toEqual({ view: 'placements', value })
  })
  it.each([
    { pending: null },
    { pending: { waiting: 1, offered: 1, confirming: 0 } },
    { pending: { ...pending, switching: 2 } },
    { pending: { ...pending, waiting: -1 } },
    { pending: { ...pending, confirming: 0.25 } },
    { pending: { ...pending, offered: Number.MAX_SAFE_INTEGER + 1 } },
    { pending: { ...pending, relay_id: id } },
    { pending: { ...pending, idle: 0 } },
    { updated_at: 0 },
    { next_handover_at: 1950000000 },
    { next_handover_at: null },
    { ready: 6 },
    { ready: -1 },
    { nodes: { configured: 1, connected: 2 } },
    { nodes: { configured: 100, connected: 0 } },
    { devices: { ...report.devices, scheduled: 0 } },
    { devices: { ...report.devices, stable: Number.MAX_SAFE_INTEGER } },
    { devices: { ...report.devices, device_id: id } },
    { nodes: { ...report.nodes, address: 'hidden' } },
    { owner_id: id },
  ])('rejects stale or excessive summaries %j', async (change) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...report, ...change })))
    await expect(api.load('placements', null)).rejects.toMatchObject({ status: 502 })
  })
})
