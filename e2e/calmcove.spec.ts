import { expect, test, openShipsLog, runLiveChecks } from './fixtures'
import { port } from '../playwright.config'

const apex = `http://localhost:${port}`
const bay = `http://calmcove.localhost:${port}`
const saltwick = `http://saltwick.localhost:${port}`

test('sails to Calmcove and back with a host-only session', async ({ page, context }) => {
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

  const inBay = await context.cookies(`${bay}/`)
  expect(inBay).toEqual([expect.objectContaining({ name: 'captain', domain: 'calmcove.localhost', path: '/', httpOnly: true, sameSite: 'Lax' })])
  expect(await context.cookies(`${apex}/`)).toEqual([])
  expect(await context.cookies(`${apex}/leaks`)).toEqual([])
  expect(await context.cookies(`${apex}/calmcovex`)).toEqual([])

  await page.getByTestId('captain-market').click()
  await expect(page).toHaveURL(`${bay}/market`)
  await expect(page.locator('[data-market-board]')).toBeVisible()

  // The apex's page is requested without the bay's cookie.
  const chart = page.waitForRequest(request => request.url() === `${apex}/`)
  await page.goto(`${apex}/`)
  expect((await (await chart).allHeaders()).cookie).toBeUndefined()
  await expect(page.getByTestId('sea-map-capital')).toBeVisible()
  await page.getByRole('link', { name: /^Calmcove/ }).last().click()
  await expect(page).toHaveURL(new RegExp(`^${bay}/?$`))
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Calmcove')

  await page.getByRole('button', { name: 'Sail to Saltwick' }).click()
  await expect(page).toHaveURL(`${saltwick}/`)
  await expect(page.getByTestId('captain-whereabouts')).toHaveText('Docked at Saltwick')
})

test('shows in the ship\'s log that the static directory found Calmcove, and that nothing leaks there', async ({ page }) => {
  await page.goto(`${bay}`)
  await openShipsLog(page)
  await expect(page.getByTestId('resolution-host')).toHaveText('calmcove.localhost')
  await expect(page.getByTestId('resolution-matched-by')).toHaveText('The static directory')

  const report = await runLiveChecks(page)
  for (const check of ['cache', 'payload', 'cookie', 'ledger', 'sitemap', 'image'])
    await expect(report.locator(`[data-check="${check}"]`)).toHaveAttribute('data-status', 'pass')
  await expect(report.locator('[data-check="cookie"]')).toContainText('host-only')
})

test('moves old document links to Calmcove and expires its path cookie', async ({ page, context }) => {
  await context.addCookies([{ name: 'captain', domain: 'localhost', path: '/calmcove', value: 'old-session' }])
  expect(await context.cookies(`${apex}/calmcove`)).toHaveLength(1)
  await page.goto(`${apex}/calmcove/market?from=chart`)
  await expect(page).toHaveURL(`${bay}/market`)
  expect(await context.cookies(`${apex}/calmcove`)).toEqual([])
})
