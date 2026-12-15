import { expect, test, openShipsLog } from './fixtures'
import { port } from '../playwright.config'

/**
 * The capital's bay: Calmcove, a port with no host of its own, below its
 * prefix on the apex's host, `localhost/calmcove` here.
 */
const apex = `http://localhost:${port}`
const bay = `${apex}/calmcove`
const saltwick = `http://saltwick.localhost:${port}`

test('sails from a subdomain port into the bay and back, its cookie kept to the bay\'s path', async ({ page, context }) => {
  await page.goto(`${saltwick}/`)
  const offer = page.getByTestId('captain-offer')
  await expect(offer).toHaveText(/^[A-Z][a-z]+ [A-Z][a-z]+$/)
  const name = (await offer.textContent())!.trim()
  await page.getByRole('button', { name: `Sign on as ${name}` }).click()
  await expect(page.getByTestId('captain-name')).toHaveText(name)

  await page.getByRole('button', { name: 'Sail to Calmcove' }).click()
  // The ticket is swapped at the bay's /dock, which sends the browser on to its quay.
  await expect(page).toHaveURL(`${bay}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Calmcove')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.getByTestId('captain-name')).toHaveText(name)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Calmcove')
  await expect(page.getByTestId('captain-coins')).toHaveText('95')
  await expect(page.getByTestId('sea-map-ship')).toHaveAttribute('aria-label', 'Your ship, docked at Calmcove')

  // The bay's cookie is kept to its path: the browser sends it below the
  // prefix, and to none of the apex's pages, which share its host.
  const inBay = await context.cookies(`${bay}/`)
  expect(inBay).toEqual([expect.objectContaining({ name: 'captain', domain: 'localhost', path: '/calmcove', httpOnly: true, sameSite: 'Lax' })])
  expect(await context.cookies(`${apex}/`)).toEqual([])
  expect(await context.cookies(`${apex}/leaks`)).toEqual([])
  expect(await context.cookies(`${apex}/calmcovex`)).toEqual([])

  // A link of the app stays below the prefix: the market, rendered on the server.
  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${bay}/market`)
  await expect(page.locator('[data-market-board]')).toBeVisible()

  // The apex's page is requested without the bay's cookie.
  const chart = page.waitForRequest(request => request.url() === `${apex}/`)
  await page.goto(`${apex}/`)
  expect((await (await chart).allHeaders()).cookie).toBeUndefined()
  await expect(page.getByTestId('sea-map-capital')).toBeVisible()
  await page.getByTestId('bay-port').getByRole('link').click()
  // The link has no trailing slash, as the canonical URL; the router, whose
  // base is `/calmcove/`, may add it once the page is hydrated.
  await expect(page).toHaveURL(new RegExp(`^${bay}/?$`))
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Calmcove')

  await page.getByRole('button', { name: 'Sail to Saltwick' }).click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Saltwick')
})

test('shows in the ship\'s log that the path resolver found the bay, and that nothing leaks there', async ({ page }) => {
  await page.goto(`${bay}`)
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-host')).toHaveText('localhost')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The path resolver')
  await expect(page.getByTestId('resolution-path-prefix')).toHaveText('/calmcove')

  const report = page.getByTestId('leak-report')
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="cookie"]')).toContainText('Path=/calmcove')
})

test('sends a seeded port named in the path to its own host, and the bay\'s subdomain to the bay', async ({ page }) => {
  await page.goto(`${apex}/saltwick`)
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Saltwick')

  await page.goto(`http://calmcove.localhost:${port}/market`)
  await expect(page).toHaveURL(`${bay}/market`)
})
