import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, url } = operatorFixture()
const button = (root, name) => root.getByRole('button', { name, exact: true })

async function heldMembership(page) {
  await login(page, 'lead', credentials.lead)
  const now = Math.floor(Date.now() / 1000)
  await page.clock.install({ time: new Date(now * 1000) })
  const accounts = ['a', 'b'].map((letter) => ({
    id: randomUUID(),
    masked_email: letter + '•••@e•••',
    suspended: false,
    plan: 'pro',
    version: 1,
  }))
  const path = url() + '/admin/v1/accounts'
  const received = Promise.withResolvers()
  const release = Promise.withResolvers()
  let writes = 0
  await page.route(path, (route) => route.fulfill({ json: { items: accounts, next_cursor: null } }))
  await page.route(path + '/*/membership', async (route) => {
    const first = route.request().url().includes(accounts[0].id)
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: { plan: 'pro', revision: 2, starts_at: now - 10, ends_at: now + (first ? 8 : 300) },
      })
    expect(first).toBe(true)
    writes++
    received.resolve()
    await release.promise
    return route.fulfill({ json: { plan: 'free', revision: 3, starts_at: now, ends_at: null } })
  })
  await button(page, 'Accounts').click()
  const open = (letter) =>
    page
      .getByRole('row')
      .filter({ hasText: letter + '•••@e•••' })
      .getByRole('button', { name: /Edit membership/ })
      .click()
  await open('a')
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('New plan').selectOption('free')
  await dialog.getByLabel('Reason').selectOption('review')
  await dialog.getByRole('checkbox').check()
  await button(dialog, 'Return to Free').click()
  await received.promise
  return { dialog, open, release: () => release.resolve(), writes: () => writes }
}

test('expiry during a membership write cannot offer a second decision', async ({ page }) => {
  const { dialog, release, writes } = await heldMembership(page)
  try {
    await page.clock.fastForward(11_000)
    await page.clock.runFor(200)
    await expect(dialog.locator('button:enabled')).toHaveCount(0)
    await expect(button(dialog, 'Saving…')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
  } finally {
    release()
  }
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('Change saved.')).toBeVisible()
  expect(writes()).toBe(1)
})

test('a detached membership response cannot discard another draft', async ({ page }) => {
  const { dialog, open, release, writes } = await heldMembership(page)
  try {
    // Simulate dismissal by the browser while the original PUT is in flight.
    await dialog.evaluate((node) => node.close())
    await open('b')
    await expect(dialog.getByText('b•••@e•••')).toBeVisible()
    await dialog.getByLabel('New plan').selectOption('ultra')
    await dialog.getByLabel('Reason').selectOption('security')
    const done = page.waitForResponse((r) => r.request().method() === 'PUT')
    release()
    await (await done).finished()
    await page.clock.runFor(200)
    await expect(dialog.getByLabel('New plan')).toHaveValue('ultra')
    await expect(dialog.getByLabel('Reason')).toHaveValue('security')
    await expect(page.getByText('Change saved.')).toHaveCount(0)
    expect(writes()).toBe(1)
  } finally {
    release()
  }
})

test('a saved membership remains confirmed when the account list cannot reload', async ({
  page,
}) => {
  const { release, writes } = await heldMembership(page)
  await page.route(url() + '/admin/v1/accounts', (route) => route.abort('connectionfailed'), {
    times: 1,
  })
  release()
  const alert = page.getByRole('alert')
  await expect(alert).toContainText('Change saved.')
  await expect(alert).toContainText('could not be refreshed')
  await expect(page.getByText(/unconfirmed/i)).toHaveCount(0)
  await expect(page.getByRole('table')).toHaveCount(0)
  await button(page, 'Refresh').click()
  await expect(page.getByRole('table')).toBeVisible()
  expect(writes()).toBe(1)
})
