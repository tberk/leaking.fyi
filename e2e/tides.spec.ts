import { port } from '../playwright.config'
import { expect, hydrated, openShipsLog, test, translator } from './fixtures'

for (const [id, lang] of [['saltwick', 'en'], ['gullhaven', 'nl']] as const) {
  test(`opening the log at ${id} compares only the current origin’s public tide document`, async ({ page }) => {
    const origin = `http://${id}.localhost:${port}`
    await page.goto(origin)
    await page.getByRole('link', { name: translator(lang)('tides.title') }).click()
    await expect(page).toHaveURL(`${origin}/tides`)
    const render = await page.locator('[data-tide-id]').getAttribute('data-tide-id')
    expect(render).toBeTruthy()
    await page.reload()
    await hydrated(page)
    const requests: string[] = []
    page.on('request', (request) => {
      if (/^\/(?:tides|api\/(?:leaks|captain))/.test(new URL(request.url()).pathname))
        requests.push(request.url())
    })
    await openShipsLog(page)
    const section = page.getByRole('region', { name: 'Tide Report cache' })
    await expect(section.getByTestId('tide-render')).toHaveText(render!)
    await expect(section).toContainText(`${id}.localhost:${port}`)
    await expect(section).toContainText('60 seconds')
    await expect(section).toContainText('The cache returned the same render.')
    expect(requests.sort()).toEqual([`${origin}/api/leaks/latest`, `${origin}/tides`])
    await page.keyboard.press('Escape')
    await page.getByRole('link', { name: translator(lang)('common.backToQuay') }).click()
    await expect(page).toHaveURL(`${origin}/`)
  })
}

test('the mobile report fits across languages and colour schemes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', (message) => {
    if (/hydration/i.test(message.text()))
      errors.push(message.text())
  })
  const cases = [
    ['saltwick', 'en', 'light'],
    ['tidemoor', 'fr', 'dark'],
    ['gullhaven', 'nl', 'light'],
    ['kelpford', 'de', 'dark'],
    ['foamwell', 'es', 'light'],
  ] as const
  for (const [id, lang, colorScheme] of cases) {
    await page.emulateMedia({ colorScheme })
    await page.goto(`http://${id}.localhost:${port}/tides`)
    await hydrated(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(translator(lang)('tides.title'))
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  }
  expect(errors).toEqual([])
})

test('the log distinguishes a new tide render from a document for another owner', async ({ page }) => {
  const host = `saltwick.localhost:${port}`
  await page.goto(`http://${host}/tides`)
  await hydrated(page)
  const original = await page.locator('[data-tide-id]').getAttribute('data-tide-id')
  let owner = 'saltwick'
  await page.route('**/tides', route => route.fulfill({
    contentType: 'text/html',
    body: `<div data-tide-port="${owner}" data-tide-host="${host}" data-tide-at="2026-12-01T10:00:00.000Z" data-tide-id="next-render"></div>`,
  }))
  const section = page.getByRole('region', { name: 'Tide Report cache' })
  await openShipsLog(page)
  await expect(section).toContainText('The cache now returns next-render')
  await expect(section.getByTestId('tide-render')).toHaveText(original!)
  await page.keyboard.press('Escape')
  await expect(section).toBeHidden()

  owner = 'gullhaven'
  await openShipsLog(page)
  await expect(section).toContainText('Could not verify the current render')
  await expect(section).not.toContainText('next-render')
})
