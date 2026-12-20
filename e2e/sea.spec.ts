import { expect, test, openShipsLog, runLiveChecks } from './fixtures'
import { port } from '../playwright.config'

// Chromium resolves `*.localhost` to the loopback address, so every port has a
// host of its own without a hosts file.
const apex = `http://localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`

test('charts the seeded ports on the apex', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every ship leaks. No port does.')
  await expect(page).toHaveTitle('leaking.fyi')
  const chart = page.getByRole('group', { name: 'The sea chart' })
  for (const name of ['Saltwick', 'Gullhaven', 'Tidemoor', 'Brinmouth', 'Kelpford', 'Foamwell'])
    await expect(chart.getByRole('link', { name: new RegExp(`^${name}`) })).toBeVisible()
})

test('introduces Nuxt Tenancy and starts a game at Saltwick', async ({ page }) => {
  await page.goto(`${apex}/`)
  const intro = page.getByRole('region', { name: 'How it works' })
  await expect(intro).toContainText('One Nuxt app serves every port. Each port is a tenant.')
  await expect(intro.getByRole('link', { name: 'Nuxt Tenancy' })).toHaveAttribute('href', 'https://nuxt-tenancy.tberk.com/')
  await expect(intro.getByRole('link', { name: 'Saltwick' })).toHaveAttribute('href', `${saltwick}/`)
  await expect(intro.getByRole('link', { name: 'Gullhaven' })).toHaveAttribute('href', `http://gullhaven.localhost:${port}/`)
  await page.getByRole('link', { name: 'Play at Saltwick' }).click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByRole('button', { name: /^Sign on as / })).toBeVisible()
})

test('keeps navigation and the ship’s log within reach on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const header = page.getByRole('banner')
  for (const url of [
    `${apex}/`, `${apex}/leaks`, `${saltwick}/`, `${saltwick}/tides`,
    `${saltwick}/leaks`, `http://nowhere.localhost:${port}/`,
  ]) {
    await page.goto(url)
    if (url === `${apex}/`) {
      for (const name of ['Found', 'Captains', 'Leaks'])
        await expect(header.getByRole('link', { name })).toBeInViewport({ ratio: 1 })
    }
    await expect(header.getByRole('button', { name: 'Ship\'s log' })).toBeInViewport({ ratio: 1 })
    expect(await header.evaluate(el => el.scrollWidth)).toBe(320)
    expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBe(320)
    await openShipsLog(page)
    await expect(page.getByTestId('resolution-host')).toHaveText(new URL(url).hostname)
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
  await expect(page).toHaveURL(`${apex}/`)
})

test('shows in the ship\'s log how a port was resolved and that nothing leaks', async ({ page }) => {
  await page.goto(`${saltwick}/`)
  await openShipsLog(page)

  await expect(page.getByTestId('resolution-host')).toHaveText('saltwick.localhost')
  await expect(page.getByTestId('resolution-tenant-id')).toHaveText('saltwick')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The static directory')

  const report = await runLiveChecks(page)
  await expect(report.locator('[data-check="cache"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="payload"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="cookie"]')).toHaveAttribute('data-status', 'pass')
  // Passes with or without a trade in Saltwick, which another test may have made.
  await expect(report.locator('[data-check="ledger"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="sitemap"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="image"]')).toHaveAttribute('data-status', 'pass')
})

test('links the chart introduction to the leak report and shows its scope in the ship\'s log', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Read the leak report' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-route-scope')).toHaveText('apex')
})

test('shows the leak runs of the sea on /leaks', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Leaks' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await expect(page.getByTestId('leaks-verdict')).toContainText('All isolation checks passed')
  const hosts = ['', 'www.', 'harbourmaster.', 'saltwick.', 'gullhaven.', 'tidemoor.', 'brinmouth.', 'kelpford.', 'foamwell.', 'farisle.', 'calmcove.'].map(label => `${label}localhost`)
  for (const [index, host] of hosts.entries())
    await expect(page.locator('tbody tr').nth(index)).toHaveAttribute('data-host', host)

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

test('keeps /leaks from a port', async ({ page }) => {
  const res = await page.goto(`${saltwick}/leaks`)
  expect(res?.status()).toBe(404)
})

test('shows uncharted waters on a subdomain that is no port', async ({ page }) => {
  const res = await page.goto(`http://nowhere.localhost:${port}/`)
  expect(res?.status()).toBe(404)
  await expect(page.getByTestId('error-title')).toHaveText('Uncharted waters')
  await page.getByRole('link', { name: 'To the sea chart' }).click()
  await expect(page).toHaveURL(`${apex}/`)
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
  const report = await runLiveChecks(page)
  await expect(report.locator('[data-check]')).toHaveCount(6)
  expect(requests.slice(3)).toEqual(['/api/leaks/latest', '/api/leaks'])
  const cache = report.locator('[data-check="cache"]')
  await expect(cache.getByRole('link')).toBeHidden()
  await cache.locator('summary').click()
  await expect(cache.getByRole('link')).toBeVisible()
  await log.getByText('Public tenant data').click()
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
