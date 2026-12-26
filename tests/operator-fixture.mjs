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

export function operatorFixture({ budget = false, network = false } = {}) {
  const binary = resolve(process.env.DN7_SERVER_BIN ?? '../DN7-Server/target/debug/dn7-server')
  const credentials = {
    lead: randomUUID(),
    staff: randomUUID(),
    readOnly: randomUUID(),
    audit: randomUUID(),
  }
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
      ...(budget ? [['auditor', 'auditor', credentials.audit]] : []),
    ]) {
      const result = spawnSync(
        binary,
        ['provision-admin', '--data-dir', data, '--username', name, '--role', role],
        { input: password, stdio: ['pipe', 'ignore', 'ignore'], timeout: 10000 },
      )
      if (result.status !== 0) throw new Error('Failed to provision a test operator')
    }
    const flags = []
    if (budget) {
      const example = process.env.DN7_BUDGET_FIXTURE ?? resolve(binary, '../examples/admin_budget')
      const fixture = join(work, 'billing')
      const made = spawnSync(example, [fixture], { stdio: 'ignore', timeout: 10000 })
      if (made.status !== 0) throw new Error('Build the local admin_budget example first.')
      flags.push(
        '--relay-dir',
        join(fixture, 'relay'),
        '--node-budget-dir',
        join(fixture, 'node-budget'),
      )
    }
    api = spawn(
      binary,
      ['--data-dir', data, '--admin-dir', policy, '--listen', '127.0.0.1:0', ...flags],
      {
        stdio: ['ignore', 'pipe', 'ignore'],
      },
    )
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
    const registration = await request('register')
    expect(registration.status).toBe(201)
    if (network) {
      const { csrf_token } = await registration.json()
      const created = await fetch(publicOrigin + '/api/v1/networks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'http://localhost:5173',
          Cookie: registration.headers.get('set-cookie').split(';', 1)[0],
          'X-CSRF-Token': csrf_token,
          'If-Match': '"1"',
        },
        body: JSON.stringify({ name: 'hidden label', region: 'mainland' }),
        redirect: 'error',
      })
      expect(created.status).toBe(200)
      await created.body.cancel()
    }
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
    try {
      await page.getByLabel('Password').fill(password)
    } catch {
      throw new Error('Unable to enter the fixture password')
    }
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
    await expect(page.getByText('Active accounts', { exact: true })).toBeVisible()
  }

  async function snapshot(page, name) {
    const directory = process.env.DN7_ADMIN_PREVIEW_DIR
    if (directory) await page.screenshot({ path: join(directory, name + '.png'), fullPage: true })
  }

  async function accessible(page) {
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(
      scan.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
    ).toEqual([])
  }

  async function fits(page) {
    const overflow = await page.evaluate(
      () => globalThis.document.documentElement.scrollWidth > globalThis.innerWidth,
    )
    expect(overflow).toBe(false)
  }

  return { url: () => origin, login, user, credentials, snapshot, request, accessible, fits }
}
