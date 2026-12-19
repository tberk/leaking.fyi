import { port } from '../playwright.config'
import { expect, hydrated, openShipsLog, test, translator } from './fixtures'

test('the ship’s log compares the Tide Report with a live hit on the same origin', async ({ page }) => {
  const origin = `http://saltwick.localhost:${port}`
  await page.goto(origin)
  await page.getByRole('link', { name: 'Tide Report' }).click()
  await expect(page).toHaveURL(`${origin}/tides`)
  const stamp = page.locator('[data-tide-id]')
  const id = await stamp.getAttribute('data-tide-id')
  expect(id).toBeTruthy()
  await page.reload()
  await openShipsLog(page)
  await expect(page.getByTestId('tide-render')).toHaveText(id!)
  const section = page.getByRole('region', { name: 'Tide Report cache' })
  await expect(section).toContainText(`saltwick.localhost:${port}`)
  await expect(section).toContainText('60 seconds')
  await expect(section).toContainText('The live check hit this render.')
  await expect(page.getByTestId('leak-report').locator('[data-check="cache"]')).toContainText(id!)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Back to the quay' }).click()
  await expect(page).toHaveURL(`${origin}/`)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the mobile report fits in ${colorScheme} mode across languages`, async ({ page }) => {
    await page.emulateMedia({ colorScheme })
    await page.setViewportSize({ width: 360, height: 800 })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', (message) => {
      if (/hydration/i.test(message.text()))
        errors.push(message.text())
    })
    for (const [id, lang] of [['saltwick', 'en'], ['tidemoor', 'fr'], ['gullhaven', 'nl'], ['kelpford', 'de'], ['foamwell', 'es']] as const) {
      await page.goto(`http://${id}.localhost:${port}/tides`)
      await hydrated(page)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(translator(lang)('tides.title'))
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    }
    expect(errors).toEqual([])
  })
}
