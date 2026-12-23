import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomUUID } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { accessSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { createInterface } from 'node:readline'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { once } from 'node:events'
import { preview } from 'vite'
import { generate } from '../scripts/certificate.mjs'

const binary = resolve(process.env.DN7_SERVER_BIN ?? '../DN7-Server/target/debug/dn7-server')
const credentials = { lead: randomUUID(), staff: randomUUID(), readOnly: randomUUID() }
const user = { email: 'private-user@example.invalid', password: randomUUID() }
let api
let site
let work
let origin
let publicOrigin

async function freePort() {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const { port } = listener.address()
  listener.close()
  await once(listener, 'close')
  return port
}

async function request(endpoint) {
  return fetch(publicOrigin + '/api/v1/auth/' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' },
    body: JSON.stringify(user),
    redirect: 'error',
  })
}

test.beforeAll(async () => {
  accessSync(binary)
  work = mkdtempSync(join(tmpdir(), 'dn7-admin-e2e-'))
  const tls = join(work, 'tls')
  generate(tls)
  const port = await freePort()
  origin = 'https://admin.localhost:' + port
  const policy = join(work, 'operator')
  mkdirSync(policy, { mode: 0o700 })
  writeFileSync(join(policy, 'admin.json'), JSON.stringify({ origin, listen: '127.0.0.1:0' }), {
    mode: 0o600,
  })
  const data = join(work, 'data')
  for (const [name, role, password] of [
    ['lead', 'administrator', credentials.lead],
    ['staff', 'support', credentials.staff],
    ['observer', 'observer', credentials.readOnly],
  ]) {
    const result = spawnSync(
      binary,
      ['provision-admin', '--data-dir', data, '--username', name, '--role', role],
      { input: password, stdio: ['pipe', 'ignore', 'ignore'], timeout: 10000 },
    )
    if (result.status !== 0) throw new Error('Failed to provision a test operator')
  }
  api = spawn(binary, ['--data-dir', data, '--admin-dir', policy, '--listen', '127.0.0.1:0'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  const lines = createInterface({ input: api.stdout })
  let upstream
  for await (const line of lines) {
    const admin = /^DN7 Admin upstream listening on 127\.0\.0\.1:(\d+)$/.exec(line)
    if (admin) upstream = admin[1]
    const address = /^DN7 Server listening on (127\.0\.0\.1:\d+)$/.exec(line)
    if (address) {
      publicOrigin = 'http://' + address[1]
      break
    }
  }
  lines.close()
  if (!upstream || !publicOrigin) throw new Error('Expected two isolated loopback listeners')
  process.env.DN7_ADMIN_PORT = String(port)
  process.env.DN7_ADMIN_TLS_DIR = tls
  process.env.DN7_ADMIN_UPSTREAM_PORT = upstream
  site = await preview({ logLevel: 'error' })
  expect((await request('register')).status).toBe(201)
})

test.afterAll(async () => {
  if (site) await site.close()
  if (api && api.exitCode === null && api.signalCode === null) {
    const ended = once(api, 'exit')
    api.kill('SIGTERM')
    await ended
  }
  if (work) rmSync(work, { recursive: true, force: true })
})

async function login(page, username, password) {
  await page.goto(origin)
  await page.getByLabel('Operator name').fill(username)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await expect(page.getByText('Active accounts', { exact: true })).toBeVisible()
}

async function snapshot(page, name) {
  const directory = process.env.DN7_ADMIN_PREVIEW_DIR
  if (directory) await page.screenshot({ path: join(directory, name + '.png'), fullPage: true })
}

async function accessible(page) {
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(scan.violations.map((v) => v.id)).toEqual([])
}

async function fits(page) {
  const overflow = await page.evaluate(
    () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
  )
  expect(overflow).toBe(false)
}

test('ordinary operator sessions, explicit state changes and role revocation', async ({
  page,
  browser,
}) => {
  const failures = []
  page.on('pageerror', () => failures.push('unhandled browser error'))
  await page.goto(origin)
  await expect(page.getByLabel('Operator name')).toBeVisible()
  await accessible(page)
  await snapshot(page, 'login')
  await login(page, 'lead', credentials.lead)
  await accessible(page)
  await snapshot(page, 'overview')
  await page.reload()
  await expect(page.getByText('Active accounts', { exact: true })).toBeVisible()
  const cookie = (await page.context().cookies()).find((c) => c.name === '__Host-dn7_admin')
  expect(cookie?.httpOnly && cookie?.secure && cookie?.sameSite === 'Strict').toBe(true)
  expect(
    await page.evaluate(() => globalThis.localStorage.length + globalThis.sessionStorage.length),
  ).toBe(0)
  await page.getByRole('button', { name: 'Accounts', exact: true }).click()
  await expect(page.getByText('p•••@e•••')).toBeVisible()
  await expect(page.getByText(user.email)).toHaveCount(0)
  await accessible(page)
  await snapshot(page, 'accounts')
  await page.getByRole('button', { name: 'Suspend', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Suspend account' })).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Suspend', exact: true }).click()
  await dialog.getByLabel('Reason').selectOption('security')
  await accessible(page)
  await snapshot(page, 'suspend')
  await dialog.getByRole('button', { name: 'Suspend account' }).click()
  await expect(page.getByText('Change saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Edit membership/ })).toHaveCount(0)
  expect((await request('login')).status).toBe(401)
  await page.getByRole('button', { name: 'Restore', exact: true }).click()
  await dialog.getByLabel('Reason').selectOption('review')
  await dialog.getByRole('button', { name: 'Restore account' }).click()
  await expect(page.getByRole('button', { name: 'Suspend', exact: true })).toBeVisible()
  expect((await request('login')).status).toBe(200)

  const other = await browser.newContext({ ignoreHTTPSErrors: true, locale: 'en-US' })
  const staff = await other.newPage()
  await login(staff, 'staff', credentials.staff)
  await expect(staff.getByRole('button', { name: 'Audit log' })).toHaveCount(0)
  await staff.getByRole('button', { name: 'Accounts', exact: true }).click()
  await expect(staff.getByText('p•••@e•••')).toBeVisible()
  await expect(staff.getByRole('button', { name: /Edit membership/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Operators', exact: true }).click()
  const row = page.getByRole('row').filter({ hasText: 'staff' })
  await row.getByRole('button', { name: 'Edit access' }).click()
  await dialog.getByLabel('Role').selectOption('observer')
  await dialog.getByLabel('Reason').selectOption('review')
  await dialog.getByRole('button', { name: 'Apply changes' }).click()
  await expect(row.getByText('Observer')).toBeVisible()
  await staff.getByRole('button', { name: 'Refresh' }).click()
  await expect(staff.getByLabel('Operator name')).toBeVisible()
  await other.close()

  await page.getByRole('button', { name: 'Audit log' }).click()
  await expect(page.getByText('Change access', { exact: true })).toBeVisible()
  await expect(page.getByText('Update account', { exact: true })).toHaveCount(2)
  await accessible(page)
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(page.getByRole('heading', { name: '审计日志' })).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await fits(page)
  await snapshot(page, 'audit-mobile')
  await page.getByRole('button', { name: '退出登录' }).click()
  await expect(page.getByLabel('管理员名称')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Operator name')).toBeVisible()
  expect(failures).toEqual([])
})

test('limited navigation and narrow layouts', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await login(page, 'observer', credentials.readOnly)
  await expect(page.getByRole('button', { name: 'Accounts' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Operators' })).toHaveCount(0)
  await fits(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByLabel('Operator name')).toBeVisible()
  await login(page, 'lead', credentials.lead)
  for (const name of ['Overview', 'Accounts', 'Operators', 'Audit log']) {
    await page.getByRole('button', { name, exact: true }).click()
    if (name === 'Overview')
      await expect(page.getByText('Active accounts', { exact: true })).toBeVisible()
    else await expect(page.getByRole('table')).toBeVisible()
    await fits(page)
  }
})

test('only an explicit and current decision can grant, replace or retire personal membership', async ({
  page,
}) => {
  await login(page, 'lead', credentials.lead)
  const access = async (tab, plan) => {
    await tab.getByRole('button', { name: 'Accounts', exact: true }).click()
    await tab.getByRole('button', { name: plan + ' · Edit membership' }).click()
    const panel = tab.getByRole('dialog')
    await expect(panel.getByText('Current plan')).toBeVisible()
    return panel
  }
  const until = new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 16)
  const edit = async (panel, plan) => {
    await panel.getByLabel('New plan').selectOption(plan)
    if (plan !== 'free') await panel.getByLabel(/End time/).fill(until)
    await panel.getByLabel('Reason').selectOption('request')
    await panel.getByRole('checkbox').check()
  }
  const assertPlan = async (plan) => {
    await expect(page.getByRole('button', { name: plan + ' · Edit membership' })).toBeVisible()
    const result = await request('login')
    expect(result.status).toBe(200)
    expect((await result.json()).user.plan).toBe(plan.toLowerCase())
  }
  const panel = await access(page, 'Free')
  await expect(panel.getByText('No expiry')).toBeVisible()
  await panel.getByLabel('New plan').selectOption('pro')
  await panel.getByLabel('Reason').selectOption('review')
  await panel.getByLabel(/End time/).fill('2020-01-01T12:00')
  await expect(panel.getByRole('checkbox')).toBeDisabled()
  await panel.getByLabel(/End time/).fill(until)
  await panel.getByRole('checkbox').check()
  await panel.getByLabel('Reason').selectOption('request')
  await expect(panel.getByRole('button', { name: 'Grant Pro' })).toBeDisabled()
  await panel.getByRole('checkbox').check()
  await accessible(page)
  await snapshot(page, 'membership')
  const stale = await page.context().newPage()
  await stale.goto(origin)
  const stalePanel = await access(stale, 'Free')
  await edit(stalePanel, 'ultra')
  await panel.getByRole('button', { name: 'Grant Pro' }).click()
  await assertPlan('Pro')
  await stalePanel.getByRole('button', { name: 'Grant Ultra' }).click()
  await expect(stale.getByRole('alert')).toContainText('This record changed')
  await expect(stale.getByRole('button', { name: 'Pro · Edit membership' })).toBeVisible()
  await stale.close()
  await page.getByRole('button', { name: 'Pro · Edit membership' }).click()
  await expect(panel.getByText(until.replace('T', ' ') + ':00 UTC')).toBeVisible()
  await expect(panel.getByRole('option', { name: 'Pro', exact: true })).toHaveCount(0)
  await edit(panel, 'ultra')
  await expect(panel.getByText(/Unused time/)).toBeVisible()
  await page.setViewportSize({ width: 320, height: 740 })
  await fits(page)
  expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true)
  await snapshot(page, 'membership-mobile')
  await panel.getByRole('button', { name: 'Replace with Ultra' }).click()
  await assertPlan('Ultra')
  await page.getByRole('button', { name: '简体中文' }).click()
  await page.getByRole('button', { name: 'Ultra · 修改会员' }).click()
  await panel.getByLabel('新套餐').selectOption('free')
  await panel.getByLabel('变更原因').selectOption('review')
  await panel.getByRole('checkbox').check()
  await expect(panel.locator('input[type="datetime-local"]')).toHaveCount(0)
  await accessible(page)
  await snapshot(page, 'membership-end-zh')
  await panel.getByRole('button', { name: '恢复 Free' }).click()
  await expect(page.getByRole('button', { name: 'Free · 修改会员' })).toBeVisible()
  expect((await (await request('login')).json()).user.plan).toBe('free')
  await page.getByRole('button', { name: '审计日志' }).click()
  await expect(page.getByText('变更会员', { exact: true })).toHaveCount(4)
})
