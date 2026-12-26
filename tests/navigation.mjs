import { expect } from '@playwright/test'

async function inspect(page, expected, width) {
  await page.setViewportSize({ width, height: 740 })
  const info = await page.getByRole('navigation').evaluate((nav) => {
    const bounds = nav.getBoundingClientRect()
    const rows = new Map()
    const cropped = []
    for (const button of nav.querySelectorAll('button')) {
      const box = button.getBoundingClientRect()
      const row = rows.get(box.top) ?? []
      row.push(box)
      rows.set(box.top, row)
      const range = button.ownerDocument.createRange()
      const text = Array.from(button.childNodes).find(
        (child) => child.nodeType === 3 && child.textContent.trim(),
      )
      if (!text) {
        cropped.push('no label')
        continue
      }
      range.selectNodeContents(text)
      const fits = Array.from(range.getClientRects()).every(
        (r) =>
          r.left >= box.left - 0.5 &&
          r.right <= box.right + 0.5 &&
          r.top >= box.top &&
          r.bottom <= box.bottom,
      )
      if (
        !fits ||
        button.scrollWidth > button.clientWidth + 1 ||
        box.left < bounds.left - 0.5 ||
        box.right > bounds.right + 0.5 ||
        box.height < 44
      )
        cropped.push(button.textContent)
    }
    return {
      cropped,
      layout: Array.from(rows.values(), (row) => row.length),
      centered: Array.from(rows.values()).every(
        (row) =>
          Math.abs(row[0].left + row[row.length - 1].right - (bounds.left + bounds.right)) <= 1,
      ),
    }
  })
  expect(info, 'mobile navigation at ' + width).toEqual({
    cropped: [],
    layout:
      expected === 7 && width <= 850
        ? width <= 380
          ? [3, 2, 2]
          : [4, 3]
        : expected === 4 && width <= 380
          ? [2, 2]
          : [expected],
    centered: true,
  })
}

export async function navigation(page, count) {
  const buttons = page.getByRole('navigation').getByRole('button')
  const original = page.viewportSize()
  await expect(buttons).toHaveCount(count)
  for (const width of [850, 731, 661, 660, 631, 630, 381, 380, 520, 519, 430, 390, 360, 320, 300])
    await inspect(page, count, width)
  await inspect(page, count, 320)
  await buttons.first().focus()
  for (let index = 1; index < count; index++) {
    await page.keyboard.press('Tab')
    await expect(buttons.nth(index)).toBeFocused()
    await expect(buttons.nth(index)).toHaveCSS('outline-style', 'solid')
  }
  // Exercise a wider fallback font without relaxing the application's CSP.
  const url = new URL('/__test__/fallback.css', page.url()).href
  await page.route(url, (route) =>
    route.fulfill({
      contentType: 'text/css',
      body: 'nav button {font-family: monospace;letter-spacing:0.06em;font-weight:700}',
    }),
  )
  try {
    const style = await page.addStyleTag({ url })
    await expect(buttons.first()).toHaveCSS('font-family', 'monospace')
    await inspect(page, count, 320)
    await inspect(page, count, 520)
    await style.evaluate((el) => el.remove())
  } finally {
    await page.unroute(url)
  }
  await page.setViewportSize(original)
}
