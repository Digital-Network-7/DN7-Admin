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
      ['overview'],
      ['overview', 'accounts'],
      ['overview', 'audit'],
      ['overview', 'accounts', 'operators', 'audit'],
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
})
