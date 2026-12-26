import { expect, test } from '@playwright/test'
import { operatorFixture } from './operator-fixture.mjs'

const { login, credentials, accessible, fits, snapshot } = operatorFixture()

for (const timezoneId of ['Asia/Shanghai', 'America/Los_Angeles']) {
  test.describe(timezoneId, () => {
    test.use({ timezoneId })
    test('preserves the UTC date, year and seconds across New Year in both languages', async ({
      page,
    }) => {
      await login(page, 'lead', credentials.lead)
      const instants = ['2027-01-01T00:00:01', '2026-12-31T16:00:00', '2025-12-31T16:00:00']
      const items = instants.map((instant, i) => ({
        occurred_at: Date.parse(instant + 'Z') / 1000,
        sequence: String(instants.length - i),
        action: 'membership.expire',
        actor_id: null,
        subject_id: null,
        outcome: 'ok',
        reason: null,
        previous: 'pro',
        current: 'free',
      }))
      await page.route('**/admin/v1/audit', (route) =>
        route.fulfill({ json: { items, next_cursor: null } }),
      )
      await page.getByRole('button', { name: 'Audit log' }).click()
      const times = page.locator('.audit time')
      const labels = instants.map((instant) => instant.replace('T', ' ') + ' UTC')
      await expect(times).toHaveText(labels)
      for (const [index, instant] of instants.entries()) {
        await expect(times.nth(index)).toHaveAttribute('datetime', instant + '.000Z')
      }
      await accessible(page)
      await page.setViewportSize({ width: 320, height: 740 })
      await fits(page)
      await page.getByRole('button', { name: '简体中文' }).click()
      await expect(page.getByRole('heading', { name: '审计日志' })).toBeVisible()
      await expect(times).toHaveText(labels)
      await fits(page)
      await accessible(page)
      await snapshot(page, 'audit-new-year-mobile-zh')
      await page.getByRole('button', { name: '概览', exact: true }).click()
      await expect(page.locator('.stamp')).toHaveText(
        /最近检查\s+\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\s+UTC/,
      )
      await fits(page)
    })
  })
}
