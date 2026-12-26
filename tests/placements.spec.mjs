import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, accessible, fits, snapshot, user } = operatorFixture()

test('standby health stays private and highlights missing replacements', async ({ page }) => {
  await login(page, 'observer', credentials.readOnly)
  await page.getByRole('button', { name: 'Standby', exact: true }).click()
  const connections = page.getByRole('region', { name: 'Standby connections' })
  await expect(connections.locator('dd')).toHaveText(['0', '0', '0'])
  const assignments = page.getByRole('region', { name: 'Device assignments' })
  await expect(assignments.locator('dd')).toHaveText(['0', '0', '0'])
  await expect(page.getByText('None scheduled')).toBeVisible()
  await expect(page.getByText(user.email)).toHaveCount(0)
  await expect(page.locator('.placement-report button')).toHaveCount(0)
  await accessible(page)
  const report = {
    nodes: { configured: 3, connected: 2 },
    updated_at: Date.UTC(2027, 5, 27, 14) / 1000,
    next_handover_at: Date.UTC(2027, 5, 28, 7) / 1000,
    ready: 10,
    devices: {
      unassigned: 9,
      stable: 12,
      scheduled: 6,
      awaiting_confirmation: 2,
      missing_replacement: 4,
      expired: 1,
    },
  }
  const api = '**/admin/v1/overview/placements'
  const progress = page.getByRole('region', { name: 'Standby in progress' })
  const pending = { waiting: 5, offered: 4, confirming: 3, switching: 2 }
  let detailed = true
  await page.route(api, (route) => {
    expect(route.request().headers().accept).toBe(
      'application/json;profile=dn7-standby, application/json',
    )
    return route.fulfill({ json: detailed ? { ...report, pending } : report })
  })
  await page.getByRole('button', { name: 'Refresh' }).click()
  await expect(progress.locator('dd')).toHaveText(['5', '4', '3', '2'])
  await expect(connections.locator('dd')).toHaveText(['3', '2', '10'])
  await expect(page.locator('.placement-report')).toContainText('a control link to the Server')
  await expect(assignments.locator('dd')).toHaveText(['9', '12', '6'])
  await expect(page.getByText('Needs attention')).toBeVisible()
  const handovers = page.getByRole('region', { name: 'Relay handovers' })
  await expect(handovers.getByText('Window open, unconfirmed')).toBeVisible()
  await expect(handovers.getByText('Next window opens · Beijing time')).toBeVisible()
  await expect(page.locator('.placement-report')).toContainText('including offline devices')
  await expect(handovers.locator('dd')).toHaveText(['2', '4', '1', /15:00:00/])
  await expect(handovers.locator('time')).toHaveAttribute('datetime', '2027-06-28T07:00:00.000Z')
  await fits(page)
  await accessible(page)
  await snapshot(page, 'standby')
  await page.setViewportSize({ width: 320, height: 740 })
  await fits(page)
  await snapshot(page, 'standby-mobile-en')
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(page.getByRole('region', { name: '设备待命进展' }).locator('dd')).toHaveText([
    '5',
    '4',
    '3',
    '2',
  ])
  await expect(page.getByText('缺少可用接替节点')).toBeVisible()
  await expect(page.locator('.placement-report')).toContainText('Agent 和 Relay 双方确认')
  await expect(page.getByText('已进入接替窗口，待确认')).toBeVisible()
  await expect(page.getByText('下次接替窗口开始 · 北京时间')).toBeVisible()
  await expect(page.locator('.placement-report')).toContainText('退役前 48 小时开启')
  await expect(page.locator('.placement-report time')).toHaveText(/15:00:00/)
  await fits(page)
  await accessible(page)
  await snapshot(page, 'standby-mobile-zh')
  detailed = false
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByRole('region', { name: '设备待命进展' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: '设备绑定' }).locator('dd')).toHaveText([
    '9',
    '12',
    '6',
  ])
  await page.unroute(api)
  await page.route(api, (route) => route.fulfill({ json: { ...report, owner: user.email } }))
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.placement-report')).toHaveCount(0)
  await expect(page.getByText(user.email)).toHaveCount(0)
  await page.unroute(api)
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByText('暂无安排')).toBeVisible()
})
