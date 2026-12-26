import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, accessible, fits, url, snapshot } = operatorFixture()

function serviceRows(page) {
  return (name) =>
    page
      .locator('.services dl > div')
      .filter({ has: page.getByText(name, { exact: true }) })
      .locator('dd')
}

test('separates terminal and file control from Agent control and new pairing', async ({ page }) => {
  const path = url() + '/admin/v1/overview'
  const pending = page.waitForResponse(path)
  await login(page, 'observer', credentials.readOnly)
  const response = await pending
  expect(response.request().headers()['x-dn7-overview-services']).toBe('1')
  expect(response.request().headers()['x-dn7-overview-health']).toBe('1')
  expect(response.headers()['cache-control']).toContain('no-store')
  const live = await response.json()
  const service = serviceRows(page)
  const extended = 'file_relay' in live
  await expect(service('Terminal control')).toHaveText('Not configured')
  await expect(service('File control')).toHaveText(extended ? 'Not configured' : 'Unknown')
  await expect(service('Agent control')).toHaveText(extended ? 'Unavailable' : 'Unknown')
  await expect(service('New pairing')).toHaveText(extended ? 'Unavailable' : 'Unknown')
  if ('health' in live) {
    await expect(service('New terminal sessions')).toHaveText('No connection')
    await expect(service('New file tasks')).toHaveText('No connection')
    await expect(service('Agent history')).toHaveText('Passed')
    await expect(service('Metering dates')).toHaveText('Disabled')
  } else {
    await expect(page.locator('.service-health')).toHaveCount(0)
  }
  await snapshot(page, 'overview-services')

  const legacy = {
    updated_at: 1950000000,
    accounts: { active: 1, suspended: 0 },
    relay: { configured: false, connected: false, ready: 0, pending: 0, closing: 0 },
    agents: { configured: false, bound: 1, online: 1 },
  }
  let report = legacy
  await page.route(path, (route) => route.fulfill({ json: report }))
  const refresh = page.getByRole('button', { name: 'Refresh' })
  await refresh.click()
  await expect(service('Online')).toHaveText('1')
  await expect(page.locator('.service-health')).toHaveCount(0)
  await expect(service('Terminal control')).toHaveText('Not configured')
  await expect(service('File control')).toHaveText('Unknown')
  await expect(service('Agent control')).toHaveText('Unknown')
  await expect(service('New pairing')).toHaveText('Unknown')
  report = {
    ...legacy,
    file_relay: { configured: true, connected: true },
    agents: { ...legacy.agents, configured: true, pairing_available: false },
  }
  await refresh.click()
  await expect(service('Terminal control')).toHaveText('Not configured')
  await expect(service('File control')).toHaveText('Connected')
  await expect(service('Agent control')).toHaveText('Available')
  await expect(page.locator('.service-health')).toHaveCount(0)
  await expect(service('New pairing')).toHaveText('Unavailable')
  await expect(service('Online')).toHaveText('1')
  await accessible(page)
  await page.setViewportSize({ width: 320, height: 740 })
  await fits(page)
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(service('终端控制')).toHaveText('未配置')
  await expect(service('文件传输控制')).toHaveText('已连接')
  await expect(service('Agent 控制')).toHaveText('可用')
  await expect(service('新设备配对')).toHaveText('不可用')
  await fits(page)
  await accessible(page)
  await snapshot(page, 'overview-services-mobile-zh')

  report = {
    ...report,
    file_relay: { configured: true, connected: false },
    agents: { ...report.agents, online: 0, pairing_available: true },
  }
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(service('文件传输控制')).toHaveText('已断开')
  await expect(service('在线')).toHaveText('0')
  await expect(service('新设备配对')).toHaveText('可用')
})

test('shows reported admission and time checks independently, including on mobile', async ({
  page,
}) => {
  const path = url() + '/admin/v1/overview'
  const service = serviceRows(page)
  const health = {
    agent_history: 'paused',
    metering_dates: 'active',
    terminal_admission: 'stopped',
    file_admission: 'stale',
  }
  const report = {
    updated_at: 1950000000,
    accounts: { active: 2, suspended: 0 },
    relay: { configured: true, connected: true, ready: 1, pending: 0, closing: 0 },
    agents: { configured: true, bound: 2, online: 1, pairing_available: true },
    file_relay: { configured: true, connected: true },
    health,
  }
  await page.route(path, (route) => route.fulfill({ json: report }))
  await login(page, 'observer', credentials.readOnly)
  await expect(service('Terminal control')).toHaveText('Connected')
  await expect(service('Terminals ready')).toHaveText('1')
  await expect(service('File control')).toHaveText('Connected')
  await expect(service('New terminal sessions')).toHaveText('Stopped')
  await expect(service('New file tasks')).toHaveText('Signal expired')
  await expect(service('Agent history')).toHaveText('Paused')
  await expect(service('Metering dates')).toHaveText('Passed')
  await expect(page.getByRole('status')).toContainText('UTC')
  await expect(page.locator('.service-health button')).toHaveCount(0)
  await accessible(page)
  await snapshot(page, 'overview-health')
  await page.setViewportSize({ width: 320, height: 740 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await fits(page)
  await snapshot(page, 'overview-health-mobile-en')
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(service('新终端会话')).toHaveText('已停止接单')
  await expect(service('新文件任务')).toHaveText('信号已过期')
  await expect(service('Agent 历史写入')).toHaveText('已暂停')
  await expect(page.getByRole('status')).toContainText('核准')
  await snapshot(page, 'overview-health-mobile-zh')
  const refresh = page.getByRole('button', { name: '刷新' })
  report.health = {
    agent_history: 'active',
    metering_dates: 'paused',
    terminal_admission: 'ready',
    file_admission: 'legacy',
  }
  await refresh.click()
  await expect(service('新终端会话')).toHaveText('接收新任务')
  await expect(service('新文件任务')).toHaveText('未知')
  await expect(page.getByText(/未协商上报接单状态/)).toBeVisible()
  await expect(service('Agent 历史写入')).toHaveText('校验通过')
  await expect(service('计量日期归属')).toHaveText('已暂停')
  await expect(page.getByRole('status')).toContainText('核准')
  await fits(page)
  await accessible(page)

  report.file_relay.connected = false
  report.health.file_admission = null
  report.health.metering_dates = 'disabled'
  await refresh.click()
  await expect(service('新文件任务')).toHaveText('未连接')
  await expect(service('计量日期归属')).toHaveText('未启用')
  await expect(page.getByRole('status')).toHaveCount(0)

  report.health.file_admission = 'ready'
  await refresh.click()
  await expect(page.getByRole('alert')).toContainText('无法核实')
  await expect(page.locator('.service-health')).toHaveCount(0)
})
