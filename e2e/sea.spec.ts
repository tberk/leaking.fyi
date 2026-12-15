import { expect, test } from './fixtures'
import { port } from '../playwright.config'

// Chromium resolves `*.localhost` to the loopback address, so every port has a
// host of its own without a hosts file.
const apex = `http://localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`

test('charts the seeded ports on the apex', async ({ page }) => {
  await page.goto(`${apex}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every ship leaks. No port does.')
  await expect(page).toHaveTitle('leaking.fyi')
  for (const name of ['Saltwick', 'Gullhaven', 'Tidemoor', 'Brinmouth', 'Kelpford', 'Foamwell'])
    await expect(page.getByRole('link', { name: new RegExp(`^${name}`) }).first()).toBeVisible()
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
  await page.getByRole('button', { name: 'Ship\'s log' }).click()

  await expect(page.getByTestId('resolution-host')).toHaveText('saltwick.localhost')
  await expect(page.getByTestId('resolution-state')).toHaveText('tenant')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The subdomain resolver')

  const report = page.getByTestId('leak-report')
  await expect(report.locator('[data-check="cache"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="payload"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="cookie"]')).toHaveAttribute('data-status', 'pass')
  // Passes with or without a trade in Saltwick, which another test may have made.
  await expect(report.locator('[data-check="ledger"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="sitemap"]')).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="image"]')).toHaveAttribute('data-status', 'pass')
})

test('shows the scope of /leaks in the ship\'s log', async ({ page }) => {
  await page.goto(`${apex}/leaks`)
  await page.getByRole('button', { name: 'Ship\'s log' }).click()
  await expect(page.getByTestId('resolution-route-scope')).toHaveText('"apex" from definePageMeta')
})

test('shows the leak runs of the sea on /leaks', async ({ page }) => {
  await page.goto(`${apex}/`)
  await page.getByRole('link', { name: 'Leaks' }).click()
  await expect(page).toHaveURL(`${apex}/leaks`)
  await expect(page.getByTestId('leaks-verdict')).toContainText('Nothing leaks.')
  // The apex, www, the operator host and the eight seeded ports, the far
  // island on its own domain and the bay below its prefix; ports founded by
  // other tests come after them.
  const hosts = [...['', 'www.', 'harbourmaster.', 'saltwick.', 'gullhaven.', 'tidemoor.', 'brinmouth.', 'kelpford.', 'foamwell.'].map(label => `${label}leaking.fyi`), 'farisle.tberk.com', 'leaking.fyi/calmcove']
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
