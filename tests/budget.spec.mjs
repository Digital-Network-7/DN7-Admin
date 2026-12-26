import { test, expect } from '@playwright/test'
import { navigation } from './navigation.mjs'
import { operatorFixture } from './operator-fixture.mjs'
const { url, login, credentials, snapshot, accessible, fits } = operatorFixture({ budget: true })

const button = (root, name) => root.getByRole('button', { name, exact: true })
const control = '/admin/v1/node-budget'
// Retain millisecond precision after a fresh Server startup. A sample
// rounded down to the prior second can predate the startup fence.
function observed() {
  const now = Date.now()
  return now % 10 === 0 ? now - 1 : now
}
function reading(base, now, confirmed = '231000000000') {
  return {
    period_start_ms: base - 173004000,
    period_end_ms: base + 873960000,
    covered_until_ms: now - 12000,
    observed_at_ms: now,
    confirmed_bytes: confirmed,
    unreported_upper_bytes: '93000000',
    outstanding_bytes: '7000000',
  }
}
async function fill(page, sample) {
  const dialog = page.getByRole('dialog')
  for (const [key, value] of Object.entries(sample)) {
    await dialog
      .locator('input[name=' + key + ']')
      .fill(typeof value === 'string' ? value : new Date(value).toISOString().slice(0, 23))
  }
}
async function confirm(page, label, status = 200) {
  const dialog = page.getByRole('dialog')
  const save = button(dialog, label)
  await expect(save).toBeDisabled()
  await dialog.getByLabel('Reason').selectOption('review')
  await expect(save).toBeDisabled()
  await dialog.getByRole('checkbox').check()
  const response = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && r.url().startsWith(url() + control + '/'),
  )
  await save.click()
  const result = await response
  expect(result.status()).toBe(status)
  const body = status === 200 ? await result.json() : undefined
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.node-status')).toBeVisible()
  return body
}
const mode = (page) => page.locator('.node-status .badge')
async function layout(page) {
  await fits(page)
  expect(
    await page
      .locator('dialog[open], .node-status, .node-panels, .node-editor, .node-review')
      .evaluateAll((nodes) =>
        nodes
          .filter((e) => e.getClientRects().length)
          .every((e) => e.scrollWidth <= e.clientWidth + 1),
      ),
  ).toBe(true)
}

test('observers can inspect physical limits without any controls in either color scheme', async ({
  page,
}) => {
  await login(page, 'observer', credentials.readOnly)
  await button(page, 'Node budget').click()
  await expect(page.locator('.node-status')).toContainText('Read only')
  await expect(page.locator('.node-panels')).toContainText('800,000,000,000 B')
  await expect(page.locator('.node-panels')).toContainText('60,000,000 bps')
  await expect(page.locator('.node-actions')).toHaveCount(0)
  await navigation(page, 4)
  await button(page, '简体中文').click()
  await navigation(page, 4)
  await page.setViewportSize({ width: 320, height: 740 })
  await snapshot(page, 'node-observer-zh-mobile')
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    for (const width of [1366, 851, 630, 390, 320]) {
      await page.setViewportSize({ width, height: 760 })
      await layout(page)
    }
    await accessible(page)
  }
})

test('provider readings and decisions are independently reviewed, versioned and audited', async ({
  page,
}) => {
  const writes = []
  const keys = new Set()
  const record = (r) => {
    if (r.method() !== 'PUT' || !r.url().startsWith(url() + control)) return
    const headers = r.headers()
    const key = headers['idempotency-key']
    expect(Boolean(headers['x-csrf-token'])).toBe(true)
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(keys.has(key)).toBe(false)
    keys.add(key)
    writes.push({
      condition: headers['if-match'],
      path: new URL(r.url()).pathname,
      body: r.postDataJSON(),
    })
  }
  page.on('request', record)
  await login(page, 'lead', credentials.lead)
  await button(page, 'Node budget').click()
  await expect(mode(page)).toHaveText('Locked')
  await expect(button(page, 'Resume admission')).toBeDisabled()
  const stale = await page.context().newPage()
  stale.on('request', record)
  await stale.goto(url())
  await button(stale, 'Node budget').click()
  await expect(mode(stale)).toHaveText('Locked')
  await button(stale, 'Lock node').click()
  const current = observed()
  const sample = reading(current, current)
  await button(page, 'Update snapshot').click()
  await fill(page, sample)
  await expect(page.getByRole('dialog').locator('textarea')).toHaveCount(0)
  await accessible(page)
  await layout(page)
  await snapshot(page, 'node-editor')
  await button(page, 'Review snapshot').click()
  await expect(page.getByRole('dialog')).toContainText('565,900,000,000 B')
  await expect(page.getByRole('dialog')).toContainText('231,000,000,000 B')
  expect(writes).toHaveLength(0)
  await accessible(page)
  await snapshot(page, 'node-review')
  const locked = await confirm(page, 'Save snapshot')
  expect(locked).toMatchObject({ mode: 'locked', snapshot: sample, resume_allowed: true })
  expect(writes[0]).toMatchObject({
    condition: '"' + (locked.version - 1) + '"',
    path: control + '/snapshot',
    body: { snapshot: sample, reason: 'review', confirm: true },
  })
  await expect(button(page, 'Resume admission')).toBeEnabled()
  await expect(page.locator('.node-status')).not.toContainText('Awaiting a new provider snapshot')
  await expect(page.locator('.node-status')).toContainText('The current snapshot qualifies')
  await expect(page.locator('.node-status')).toContainText('Last lock reason')
  await button(page, '简体中文').click()
  await expect(page.locator('.node-status')).toContainText('当前快照符合恢复条件')
  await expect(button(page, '恢复准入')).toBeEnabled()
  await button(page, 'English').click()
  await button(page, 'Resume admission').click()
  const opened = await confirm(page, 'Resume admission')
  expect(opened.mode).toBe('open')
  await expect(mode(page)).toHaveText('Open')
  await snapshot(page, 'node-open')
  await confirm(stale, 'Lock node', 412)
  await expect(stale.getByRole('alert')).toContainText('record changed')
  await expect(stale.getByRole('alert')).toContainText('Change rejected')
  await expect(mode(stale)).toHaveText('Open')
  await stale.close()
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 740 })
  await layout(page)
  await accessible(page)
  await navigation(page, 7)
  await snapshot(page, 'node-open-en-mobile')
  await button(page, '简体中文').click()
  await navigation(page, 7)
  await snapshot(page, 'node-open-zh-mobile')
  await button(page, 'English').click()
  await button(page, 'Start draining').click()
  await layout(page)
  const drain = await confirm(page, 'Start draining')
  expect(drain.mode).toBe('drain')
  await expect(mode(page)).toHaveText('Draining')
  await snapshot(page, 'node-drain-mobile')
  await button(page, 'Update snapshot').click()
  await fill(page, reading(current, current, '1'))
  await button(page, 'Review snapshot').click()
  await expect(page.getByRole('alert')).toContainText('observation')
  const later = observed()
  await fill(page, reading(current, later, '1'))
  await button(page, 'Review snapshot').click()
  await expect(page.getByRole('alert')).toContainText('cannot decrease')
  expect(writes).toHaveLength(4)
  await fill(page, reading(current, later, '232000000000'))
  await layout(page)
  await button(page, 'Review snapshot').click()
  await layout(page)
  const updated = await confirm(page, 'Save snapshot')
  expect(updated.mode).toBe('drain')
  expect(updated.drain_until_ms).toBeLessThanOrEqual(drain.drain_until_ms)
  await button(page, 'Lock node').click()
  const stopped = await confirm(page, 'Lock node')
  expect(stopped.mode).toBe('locked')
  await expect(button(page, 'Resume admission')).toBeDisabled()
  await expect(page.locator('.node-status')).toContainText(
    'A fresh, qualifying snapshot is required',
  )
  await expect(page.locator('.node-status')).not.toContainText('The current snapshot qualifies')
  expect(writes).toHaveLength(6)
  await button(page, 'Audit log').click()
  for (const title of [
    'Update provider snapshot',
    'Resume admission',
    'Drain node',
    'Stop node traffic',
  ]) {
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible()
  }
  await expect(page.getByText('Draining → Locked', { exact: true })).toBeVisible()
})

test('an auditor can open audit records but cannot navigate to the node controls', async ({
  page,
}) => {
  await login(page, 'auditor', credentials.audit)
  await navigation(page, 4)
  await expect(button(page, 'Node budget')).toHaveCount(0)
  await button(page, 'Audit log').click()
  await expect(page.getByRole('table')).toBeVisible()
})

test('a malformed status exposes no controls and can be refreshed', async ({ page }) => {
  await login(page, 'lead', credentials.lead)
  await page.route(
    url() + control,
    (route) => route.fulfill({ json: { enabled: true, mode: 'open', version: 1 } }),
    { times: 1 },
  )
  await button(page, 'Node budget').click()
  await expect(page.getByRole('alert')).toContainText('unconfirmed')
  await expect(page.locator('.node-status')).toHaveCount(0)
  await expect(button(page, 'Update snapshot')).toHaveCount(0)
  await button(page, 'Refresh').click()
  await expect(page.locator('.node-status')).toBeVisible()
})

test('a missing write response causes one state check and no automatic reissue', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await login(page, 'lead', credentials.lead)
  await button(page, '简体中文').click()
  await button(page, '节点额度').click()
  await expect(page.locator('.node-status')).toBeVisible()
  await layout(page)
  await snapshot(page, 'node-zh')
  let writes = 0
  await page.route(url() + control + '/mode', async (route) => {
    writes++
    const result = await route.fetch({ maxRedirects: 0 })
    expect(result.status()).toBe(200)
    await route.abort('connectionfailed')
  })
  await button(page, '锁停节点').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('变更原因').selectOption('security')
  await dialog.getByRole('checkbox').check()
  const refreshed = page.waitForResponse((r) => r.url() === url() + control)
  await button(dialog, '锁停节点').click()
  expect((await refreshed).status()).toBe(200)
  await expect(page.getByRole('alert')).toContainText('结果尚未确认')
  await expect(page.getByText(/请求已受理/)).toHaveCount(0)
  await expect(mode(page)).toHaveText('已锁停')
  await expect(button(page, '恢复准入')).toBeDisabled()
  await expect(dialog).toHaveCount(0)
  expect(writes).toBe(1)
  await page.setViewportSize({ width: 390, height: 820 })
  await layout(page)
  await accessible(page)
  await snapshot(page, 'node-unconfirmed-zh-mobile')
})

test('an accepted decision survives a failed automatic status refresh', async ({ page }) => {
  await login(page, 'lead', credentials.lead)
  await button(page, 'Node budget').click()
  await button(page, 'Lock node').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Reason').selectOption('security')
  await dialog.getByRole('checkbox').check()
  let writes = 0
  await page.route(url() + control + '/mode', (route) => {
    writes++
    return route.continue()
  })
  await page.route(url() + control, (route) => route.abort('connectionfailed'), { times: 1 })
  await button(dialog, 'Lock node').click()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Request accepted')
  await expect(alert).toContainText('could not be refreshed')
  await expect(page.getByText(/unconfirmed/i)).toHaveCount(0)
  await expect(page.locator('.node-actions')).toHaveCount(0)
  await button(page, '简体中文').click()
  await expect(alert).toContainText('请求已受理')
  await expect(page.getByText(/结果尚未确认/)).toHaveCount(0)
  await button(page, '刷新').click()
  await expect(mode(page)).toHaveText('已锁停')
  await expect(alert).toHaveCount(0)
  expect(writes).toBe(1)
})

test('an exhausted estimate remains locked and cannot be mistaken for an unused budget', async ({
  page,
}) => {
  await login(page, 'lead', credentials.lead)
  const response = page.waitForResponse((r) => r.url() === url() + control)
  await button(page, 'Node budget').click()
  const initial = await (await response).json()
  await button(page, 'Update snapshot').click()
  const now = observed()
  const sample = reading(now, now, initial.limit_bytes)
  if (initial.snapshot) {
    sample.period_start_ms = initial.snapshot.period_start_ms
    sample.period_end_ms = initial.snapshot.period_end_ms
    sample.covered_until_ms = Math.max(sample.covered_until_ms, initial.snapshot.covered_until_ms)
  }
  const dialog = page.getByRole('dialog')
  await fill(page, sample)
  const confirmed = dialog.locator('input[name=confirmed_bytes]')
  for (const invalid of ['12.5', '15 Mbps', '0100', '100000000000000000000']) {
    await confirmed.fill(invalid)
    expect(await confirmed.evaluate((el) => el.validity.valid)).toBe(false)
    await expect(confirmed).toHaveValue(invalid)
  }
  await confirmed.fill(initial.limit_bytes)
  await button(page, 'Review snapshot').click()
  await expect(dialog.locator('strong')).toHaveText('0 B')
  await button(dialog, 'Edit').click()
  await expect(dialog.locator('[name=period_start_ms]')).toBeFocused()
  await expect(confirmed).toHaveValue(initial.limit_bytes)
  await button(page, 'Review snapshot').click()
  const exhausted = await confirm(page, 'Save snapshot')
  expect(exhausted).toMatchObject({
    mode: 'locked',
    reason: 'exhausted',
    remaining_bytes: '0',
    resume_allowed: false,
  })
  await expect(mode(page)).toHaveText('Locked')
  await expect(page.locator('.node-estimate strong')).toHaveText('0 B')
  await expect(button(page, 'Resume admission')).toBeDisabled()
  await expect(button(page, 'Start draining')).toHaveCount(0)
})
