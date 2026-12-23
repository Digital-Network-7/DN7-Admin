import { it, expect } from 'vitest'
import { deadline, anniversary, utcLabel, utcMinute } from './utc'

it('measures UTC expiration on calendar anniversaries including leap day', () => {
  const leap = Date.UTC(2028, 1, 29, 14, 12, 30) / 1000
  expect(utcLabel(leap)).toBe('2028-02-29 14:12:30\u00a0UTC')
  expect(utcMinute(anniversary(leap))).toBe('2029-02-28T14:12')
  expect(deadline('2029-02-28T14:12', leap)).toBe(Date.UTC(2029, 1, 28, 14, 12) / 1000)
  expect(deadline('2029-02-28T14:13', leap)).toBeUndefined()
  const march = Date.UTC(2027, 2, 1, 0, 0) / 1000
  expect(deadline('2028-03-01T00:00', march)).toBe(anniversary(march))
})
it('rejects past, normalized invalid dates and implicit local offsets', () => {
  const now = Date.UTC(2028, 0, 1) / 1000
  for (const text of [
    '',
    '2028-01-01T00:00',
    '2027-12-31T23:59',
    '2028-02-30T12:00',
    '2028-04-01T24:00',
    '2028-04-01T11:30Z',
    '2028-04-01T11:30+04:00',
  ])
    expect(deadline(text, now)).toBeUndefined()
})
