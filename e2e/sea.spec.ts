import { expect, hydrated, test, openShipsLog, runLiveChecks } from './fixtures'
import { port } from '../playwright.config'

// Chromium resolves `*.localhost` to the loopback address, so every port has a
// host of its own without a hosts file.
const apex = `http://localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`

test('charts the seeded ports, introduces Nuxt Tenancy and starts a game at Saltwick', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuxt Tenancy in action.')
  await expect(page).toHaveTitle('Nuxt Tenancy in action · leaking.fyi')
  const chart = page.getByRole('group', { name: 'The sea chart' })
  for (const name of ['Saltwick', 'Gullhaven', 'Tidemoor', 'Brinmouth', 'Kelpford', 'Foamwell'])
    await expect(chart.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible()

  await expect(page.getByRole('link', { name: 'Nuxt Tenancy docs' })).toHaveAttribute('href', 'https://nuxt-tenancy.tberk.com/')
  await expect(page.getByRole('link', { name: 'Take the tour' })).toHaveAttribute('href', '/how-it-works')
  await page.getByRole('link', { name: 'Sea chart', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Sea chart' })).toBeInViewport()
  await page.getByRole('link', { name: 'Play at Saltwick' }).click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByRole('button', { name: /^Sign on as / })).toBeVisible()
})

test('keeps navigation and the ship’s log within reach on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const header = page.getByRole('banner')
  for (const url of [
    `${apex}/`, `${apex}/leaks`, `${saltwick}/`, `${saltwick}/tides`,
    `http://nowhere.localhost:${port}/`,
  ]) {
    await page.goto(url)
    if (url === `${apex}/`) {
      for (const name of ['Guide', 'Code tour', 'Leak report', 'Sea chart'])
        await expect(header.getByRole('link', { name })).toBeInViewport({ ratio: 1 })
    }
    await expect(header.getByRole('button', { name: 'Ship\'s log' })).toBeInViewport({ ratio: 1 })
    expect(await header.evaluate(el => el.scrollWidth)).toBe(320)
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBe(320)
    await openShipsLog(page)
    await expect(page.getByTestId('resolution-host')).toHaveText(new URL(url).hostname)
  }
})

test('keeps the chart navigation clear of the wordmark at tablet widths', async ({ page }) => {
  await page.goto(apex)
  await hydrated(page)
  await page.evaluate(() => document.fonts.ready)
  const header = page.getByRole('banner')
  for (const width of [760, 768, 900, 1024, 1100, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    const brand = (await header.getByRole('link', { name: 'leaking.fyi' }).boundingBox())!
    const nav = (await header.getByRole('navigation').boundingBox())!
    expect(nav.x - brand.x - brand.width, String(width)).toBeGreaterThanOrEqual(12)
  }
})

test('sails from the chart to a port on its own host', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: /^Saltwick/ }).last().click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saltwick')
  await expect(page).toHaveTitle('Saltwick · leaking.fyi')
  await expect(page.locator('html')).toHaveAttribute('style', /--flag:\s*#c2410c/)

  await page.getByRole('link', { name: 'Back to the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/#chart`)
})

test('links the tour to the leak report and shows its scope in the ship\'s log', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Take the tour' }).click()
  await page.getByRole('link', { name: 'See the isolation checks' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-route-scope')).toHaveText('apex')
})

test('shows the leak runs of the sea on /leaks', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Leak report' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await expect(page.getByTestId('leaks-verdict')).toContainText('All isolation checks passed')
  const hosts = ['', 'www.', 'harbourmaster.', 'saltwick.', 'gullhaven.', 'tidemoor.', 'brinmouth.', 'kelpford.', 'foamwell.', 'farisle.', 'calmcove.'].map(label => `${label}localhost`)
  for (const [index, host] of hosts.entries())
    await expect(page.locator('tr[data-host]').nth(index)).toHaveAttribute('data-host', host)

  const port = page.locator('tr[data-host="saltwick.localhost"]')
  const operator = page.locator('tr[data-host="harbourmaster.localhost"]')
  for (const [row, check, detail] of [
    [port, 'cookie', 'gullhaven.localhost'],
    [port, 'payload', 'private canaries'],
    [operator, 'ledger', 'reserved operator'],
  ] as const) {
    const cell = row.locator(`[data-check="${check}"]`)
    await cell.locator('summary').press('Enter')
    await expect(cell.getByText(detail, { exact: false })).toBeVisible()
  }
})

test('shows uncharted waters on a subdomain that is no port', async ({ page }) => {
  const res = await page.goto(`http://nowhere.localhost:${port}/`)
  expect(res?.status()).toBe(404)
  await expect(page.getByTestId('error-title')).toHaveText('Uncharted waters')
  await page.getByRole('link', { name: 'To the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/#chart`)
})

test('reopens the log with a fresh read of the stored result and runs a probe only on request', async ({ page }) => {
  await page.goto(`${saltwick}/`)
  await expect(page.getByTestId('captain-ashore')).toBeVisible()
  const requests: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/leaks') || path === '/api/captain')
      requests.push(path)
  })
  const log = page.getByRole('dialog')
  const stored = [
    { status: 'missing' },
    { status: 'outdated', checkedAt: '2026-12-01T10:00:00.000Z' },
    { status: 'previous-owner' },
  ]
  await page.route('**/api/leaks/latest', route => route.fulfill({ json: stored.shift() }))
  for (const message of ['No scheduled result yet', '2026-12-01 10:00:00 UTC is outdated', 'belongs to a previous owner']) {
    await openShipsLog(page)
    await expect(log).toContainText(message)
    await expect(log.getByTestId('leak-report')).toHaveCount(0)
    await expect(log.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', `${apex}/how-it-works`)
    await expect(log.getByRole('link', { name: 'Full leak report' })).toHaveAttribute('href', `${apex}/leaks`)
    await page.keyboard.press('Escape')
    await expect(log).toBeHidden()
  }
  expect(requests).toEqual(Array(3).fill('/api/leaks/latest'))
  await page.unroute('**/api/leaks/latest')
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-host')).toHaveText('saltwick.localhost')
  await expect(page.getByTestId('resolution-tenant-id')).toHaveText('saltwick')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The static directory')
  const report = await runLiveChecks(page)
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
  expect(requests.slice(3)).toEqual(['/api/leaks/latest', '/api/leaks'])
  await page.route('**/api/leaks', route => route.fulfill({ status: 429, json: {} }))
  await log.getByRole('button', { name: 'Run live checks' }).click()
  await expect(log).toContainText('Live checks are busy. Try again in a minute.')
  await expect(report).toBeVisible()
  const cache = report.locator('[data-check="cache"]')
  await expect(cache.getByRole('link')).toBeHidden()
  await cache.locator('summary').click()
  await expect(cache.getByRole('link')).toBeVisible()
  await log.getByText('Public tenant data', { exact: true }).click()
  await expect(log.locator('pre')).toContainText('Saltwick')
})

test('shows the scheduled timestamp and keeps a different owner’s checks out of an open page', async ({ page }) => {
  await page.goto(`${saltwick}/`)
  const report = {
    host: 'saltwick.localhost',
    port: 'saltwick',
    checkedAt: '2026-12-01T12:34:56.000Z',
    checks: ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'].map(id => ({ id, status: 'pass', detail: 'Details' })),
  }
  await page.route('**/api/leaks/latest', route => route.fulfill({ json: { status: 'current', source: 'scheduled', report } }))
  await openShipsLog(page)
  const log = page.getByRole('dialog')
  await expect(log).toContainText('Scheduled checks · 2026-12-01 12:34:56 UTC')
  await expect(log.locator('[data-status="pass"]')).toHaveCount(6)
  await page.keyboard.press('Escape')
  await expect(log).toBeHidden()

  report.port = 'replacement'
  await openShipsLog(page)
  await expect(log).toContainText('This page belongs to a previous owner')
  await expect(log.getByTestId('leak-report')).toHaveCount(0)
})
