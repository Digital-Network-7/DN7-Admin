// Operator inputs are UTC calendar values regardless of browser time zone.
function iso(seconds: number) {
  return new Date(seconds * 1000).toISOString()
}

export function utcLabel(seconds: number) {
  return iso(seconds).slice(0, 19).replace('T', ' ') + '\u00a0UTC'
}

export function utcMinute(seconds: number) {
  return iso(seconds).slice(0, 16)
}

export function anniversary(seconds: number) {
  const date = new Date(seconds * 1000)
  const month = date.getUTCMonth()
  date.setUTCFullYear(date.getUTCFullYear() + 1)
  // A February 29 anniversary falls on the last day of February.
  if (date.getUTCMonth() !== month) date.setUTCDate(0)
  return Math.floor(date.valueOf() / 1000)
}

export function deadline(text: string, now: number): number | undefined {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text)) return
  const value = Date.parse(text + ':00Z') / 1000
  if (!Number.isSafeInteger(value) || utcMinute(value) !== text) return
  if (value <= now || value > anniversary(now)) return
  return value
}
