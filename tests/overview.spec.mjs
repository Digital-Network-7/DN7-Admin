import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, accessible, fits, url, snapshot } = operatorFixture()

test('separates terminal and file control from Agent control and new pairing', async ({ page }) => {
  const path = url() + '/admin/v1/overview'
  const pending = page.waitForResponse(path)
  await login(page, 'observer', credentials.readOnly)
  const response = await pending
  expect(response.request().headers()['x-dn7-overview-services']).toBe('1')
  expect(response.headers()['cache-control']).toContain('no-store')
  const live = await response.json()
  const service = (name) =>
    page
      .locator('.services dl > div')
      .filter({ has: page.getByText(name, { exact: true }) })
      .locator('dd')
  const extended = 'file_relay' in live
  await expect(service('Terminal control')).toHaveText('Not configured')
  await expect(service('File control')).toHaveText(extended ? 'Not configured' : 'Unknown')
  await expect(service('Agent control')).toHaveText(extended ? 'Unavailable' : 'Unknown')
  await expect(service('New pairing')).toHaveText(extended ? 'Unavailable' : 'Unknown')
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
