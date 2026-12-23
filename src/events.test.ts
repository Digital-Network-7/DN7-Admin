import { afterEach, expect, it, vi } from 'vitest'
import { api } from './api'
import { english, eventName } from './text'

afterEach(() => vi.unstubAllGlobals())

it('reads bounded membership audit changes and recognizes automatic expiry', async () => {
  const actions = ['membership.read', 'membership.change', 'membership.replay', 'membership.expire']
  const items = actions.map((action, index) => ({
    action,
    sequence: String(4 - index),
    occurred_at: 1950000000,
    actor_id: null,
    subject_id: '9dba9545-a329-42a3-a8cb-270df8920991',
    reason: null,
    previous: 'ultra',
    current: 'free',
    outcome: 'ok',
  }))
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ items, next_cursor: null })))
  const snapshot = await api.load('audit', null)
  if (snapshot.view !== 'audit') throw new Error()
  expect(snapshot.value.items.map((event) => eventName(english, event.action))).toEqual([
    'Review membership',
    'Change membership',
    'Membership request replayed',
    'Membership expired',
  ])
})
