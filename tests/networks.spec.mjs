import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, accessible, fits, snapshot, user } = operatorFixture({ network: true })

test('an observer sees regional totals and no owner or traffic data', async ({ page }) => {
  await login(page, 'observer', credentials.readOnly)
  await page.getByRole('button', { name: 'Networks', exact: true }).click()
  const region = page.getByRole('region', { name: 'Mainland China' })
  await expect(region.locator('dd')).toHaveText(['1', '0', '0', '0'])
  await expect(page.getByRole('region', { name: 'Overseas' }).locator('dd')).toHaveText([
    '0',
    '0',
    '0',
    '0',
  ])
  await expect(page.getByRole('region', { name: 'Delivery status' }).locator('dd')).toHaveText([
    '0',
    '0',
    '0',
  ])
  await expect(page.getByText(/forwarding is off/)).toBeVisible()
  await expect(page.getByText(user.email)).toHaveCount(0)
  await expect(page.getByText('hidden label')).toHaveCount(0)
  await expect(page.locator('.network-report button')).toHaveCount(0)
  await accessible(page)
  await fits(page)
  await snapshot(page, 'private-networks')
  await page.setViewportSize({ width: 320, height: 740 })
  await fits(page)
  await page.getByRole('button', { name: '简体中文' }).click()
  await expect(page.getByRole('region', { name: '中国大陆' }).locator('dd').first()).toHaveText('1')
  await fits(page)
  await accessible(page)
  await snapshot(page, 'private-networks-mobile-zh')
  await page.route('**/admin/v1/overview/networks', (route) =>
    route.fulfill({ json: { forwarding: true } }),
  )
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.network-report')).toHaveCount(0)
  await page.unroute('**/admin/v1/overview/networks')
  await page.getByRole('button', { name: '刷新' }).click()
  await expect(page.getByRole('region', { name: '中国大陆' })).toBeVisible()
})
