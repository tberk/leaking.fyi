import { expect, test, openShipsLog } from './fixtures'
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
  await expect(page.getByTestId('resolution-state')).toHaveText('tenant')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The static directory')

  const report = page.getByTestId('leak-report')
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
  await expect(page.getByTestId('resolution-route-scope')).toHaveText('"apex" from definePageMeta')
})

test('shows the leak runs of the sea on /leaks', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Leaks' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await expect(page.getByTestId('leaks-verdict')).toContainText('Nothing leaks.')
  const hosts = ['', 'www.', 'harbourmaster.', 'saltwick.', 'gullhaven.', 'tidemoor.', 'brinmouth.', 'kelpford.', 'foamwell.', 'farisle.', 'calmcove.'].map(label => `${label}localhost`)
  for (const [index, host] of hosts.entries())
    await expect(page.locator('tbody tr').nth(index)).toHaveAttribute('data-host', host)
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
